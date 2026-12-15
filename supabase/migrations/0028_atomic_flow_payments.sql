-- The provider call is verified by the server before it calls this function.
-- Ledger insert and plan application are one transaction when there is a period.
alter table public.flow_payments add column if not exists applied_at timestamptz;
comment on column public.flow_payments.applied_at is
  'Plan application timestamp. NULL is either historical (pre-migration) or pending reconciliation.';

create or replace function public.apply_flow_plan_payment(
  p_flow_order bigint, p_user uuid, p_subscription text, p_commerce_order text,
  p_amount integer, p_period_end timestamptz, p_raw jsonb
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  profile public.profiles%rowtype;
  payment public.flow_payments%rowtype;
begin
  if p_flow_order is null or p_flow_order <= 0 or p_amount is null or p_amount <= 0
     or p_user is null or nullif(p_subscription, '') is null then
    return 'invalid_payment';
  end if;

  select * into profile from public.profiles where id = p_user for update;
  if profile.id is null or profile.flow_subscription_id is distinct from p_subscription then
    return 'subscription_changed';
  end if;

  insert into public.flow_payments (flow_order, user_id, commerce_order, amount, status, raw)
    values (p_flow_order, p_user, p_commerce_order, p_amount, 2, p_raw)
    on conflict (flow_order) do nothing;
  select * into payment from public.flow_payments where flow_order = p_flow_order for update;
  if payment.user_id is distinct from p_user or payment.amount is distinct from p_amount
     or payment.status is distinct from 2
     or (payment.raw->>'subscriptionId' is not null and payment.raw->>'subscriptionId' <> p_subscription) then
    return 'order_conflict';
  end if;

  if payment.applied_at is not null then
    return 'duplicate';
  end if;
  if p_period_end is null or not isfinite(p_period_end) then
    return 'pending_period';
  end if;

  -- Old callbacks may arrive out of sequence. Never shorten the paid period or
  -- downgrade an existing Business plan. An expired period cannot grant access.
  if p_period_end > now() then
    update public.profiles
       set plan_type = case when plan_type = 'business' then 'business' else 'pro' end,
           plan_ends_at = case when plan_type = 'business' and plan_ends_at is null then null
             else greatest(plan_ends_at, p_period_end) end
     where id = p_user;
  end if;
  update public.flow_payments set applied_at = clock_timestamp() where flow_order = p_flow_order;
  return case when p_period_end <= now() then 'expired_period' else 'applied' end;
end;
$$;

revoke execute on function public.apply_flow_plan_payment(bigint, uuid, text, text, integer, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.apply_flow_plan_payment(bigint, uuid, text, text, integer, timestamptz, jsonb)
  to service_role;
