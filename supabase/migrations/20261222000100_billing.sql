begin;
create or replace function public.effective_plan_for(user_uuid uuid)
returns text language sql stable security definer set search_path='' as $$
  select coalesce((select case
    when plan_type in ('pro','business','agencia') and (plan_ends_at is null or plan_ends_at>now()) then plan_type
    when trial_ends_at>now() then 'pro' else 'free' end
    from public.profiles where id=user_uuid),'free')
$$;

create or replace function public.enforce_plan_limits()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  plan text;
  cap integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,41));
  plan := public.effective_plan_for(new.user_id);
  cap := case plan when 'free' then 3 when 'pro' then 50 end;
  if tg_op='INSERT' then
    new.created_at := now();
    if cap is not null and (select count(*) from public.coupons where user_id=new.user_id
      and created_at>=date_trunc('month',now(),'America/Santiago')) >= cap then
      raise exception 'Límite del plan alcanzado: % cupones por mes.',cap using errcode='23514';
    end if;
  end if;
  if plan='free' and ((new.loyalty_goal is not null or new.loyalty_prize is not null)
    and (tg_op='INSERT' or new.loyalty_goal is distinct from old.loyalty_goal or new.loyalty_prize is distinct from old.loyalty_prize)
    or new.logo_url is not null and (tg_op='INSERT' or new.logo_url is distinct from old.logo_url)) then
    raise exception 'Esta función requiere un plan vigente' using errcode='23514';
  end if;
  return new;
end $$;

create table public.flow_intents (
 id uuid primary key, user_id uuid not null references auth.users on delete cascade,
 customer_id text not null, plan text not null check(plan in ('pro','business')),
 period text not null check(period in ('mensual','anual')), plan_id text not null,
 amount integer not null check(amount>0), token_hash text not null unique,
 state text not null default 'pending' check(state in ('pending','creating','linked','closed','review')),
 created_at timestamptz not null default now(), subscription_id text unique
);
create unique index flow_single_registration on public.flow_intents(user_id) where state in ('creating','review');
create table public.flow_reconciliation (
 flow_order bigint primary key, subscription_id text, amount integer not null,
 commerce_order text not null, reason text not null default 'pending',
 updated_at timestamptz not null default now()
);
alter table public.flow_intents enable row level security;
alter table public.flow_reconciliation enable row level security;
revoke all on public.flow_intents,public.flow_reconciliation,public.flow_payments from public,anon,authenticated;
grant all on public.flow_intents,public.flow_reconciliation,public.flow_payments to service_role;
alter table public.flow_payments add column invoice_id bigint, add column subscription_id text,
 add column covered_until timestamptz, add column applied_at timestamptz;
create unique index flow_paid_invoice on public.flow_payments(subscription_id,invoice_id);
create index flow_profiles_subscription on public.profiles(flow_subscription_id);

create function public.claim_flow_intent(p_id uuid,p_previous text)
returns boolean language plpgsql set search_path='' as $$
declare i public.flow_intents;
begin
 select * into strict i from public.flow_intents where id=p_id for update;
 if i.state<>'pending' or i.created_at<now()-interval '1 hour' then return false; end if;
 perform 1 from public.profiles where id=i.user_id and flow_customer_id=i.customer_id
    and flow_subscription_id is not distinct from p_previous for update;
 if not found then return false; end if;
 update public.flow_intents set state='creating' where id=p_id;
 return true;
end $$;
revoke all on function public.claim_flow_intent(uuid,text) from public,anon,authenticated;
grant execute on function public.claim_flow_intent(uuid,text) to service_role;

create function public.link_flow_contract(p_intent uuid,p_subscription text,p_previous text)
returns void language plpgsql set search_path='' as $$
declare i public.flow_intents;
begin
 select * into strict i from public.flow_intents where id=p_intent and state='creating' for update;
 update public.profiles set billing_period=i.period, flow_plan=i.plan, flow_subscription_id=p_subscription
 where id=i.user_id and flow_customer_id=i.customer_id and flow_subscription_id is not distinct from p_previous;
 if not found then raise exception 'contract changed'; end if;
 update public.flow_intents set state='linked',subscription_id=p_subscription where id=p_intent;
end $$;

create function public.apply_flow_invoice(p_order bigint,p_user uuid,p_customer text,p_subscription text,
 p_invoice bigint,p_plan text,p_period text,p_until timestamptz,p_amount integer,p_commerce text)
returns text language plpgsql set search_path='' as $$
declare profile public.profiles; prior public.flow_payments; outcome text;
begin
 select * into strict profile from public.profiles where id=p_user for update;
 if profile.flow_customer_id is distinct from p_customer or profile.flow_subscription_id is distinct from p_subscription
    or coalesce(profile.flow_plan,'pro')<>p_plan or profile.billing_period is distinct from p_period
    or p_plan not in ('pro','business') or p_until is null or p_amount<=0 then
    raise exception 'contract mismatch';
 end if;
 select * into prior from public.flow_payments where flow_order=p_order;
 if found then
   if prior.user_id is distinct from p_user or prior.amount is distinct from p_amount or prior.commerce_order is distinct from p_commerce
    or (prior.applied_at is not null and (prior.invoice_id<>p_invoice or prior.subscription_id<>p_subscription)) then
    raise exception 'payment mismatch';
   end if;
   if prior.applied_at is not null then return 'duplicate'; end if;
 end if;
 insert into public.flow_payments(flow_order,user_id,commerce_order,amount,status,invoice_id,subscription_id,covered_until,applied_at)
 values(p_order,p_user,p_commerce,p_amount,2,p_invoice,p_subscription,p_until,now())
 on conflict(flow_order) do update set invoice_id=p_invoice,subscription_id=p_subscription,covered_until=p_until,applied_at=now()
 where flow_payments.user_id=p_user and flow_payments.applied_at is null;
 if not found then raise exception 'payment conflict'; end if;
 outcome := 'historical';
 if p_until>now() and (profile.plan_ends_at is null or p_until>=profile.plan_ends_at) then
   update public.profiles set plan_type=p_plan,plan_ends_at=p_until where id=p_user;
   outcome := 'applied';
 end if;
 update public.flow_reconciliation set reason=outcome,updated_at=now() where flow_order=p_order;
 return outcome;
end $$;
revoke execute on function public.link_flow_contract(uuid,text,text),public.apply_flow_invoice(bigint,uuid,text,text,bigint,text,text,timestamptz,integer,text) from public,anon,authenticated;
grant execute on function public.link_flow_contract(uuid,text,text),public.apply_flow_invoice(bigint,uuid,text,text,bigint,text,text,timestamptz,integer,text) to service_role;
commit;
