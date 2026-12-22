begin;
-- La cola contiene referencias. No hay copias del correo ni secretos de proveedores.
create table public.marketing_events(
 id uuid primary key, instance_id uuid not null references public.coupon_instances on delete cascade,
 account_id uuid not null references public.connect_accounts on delete cascade,
 kind text not null check(kind in ('activated','redeemed')),
 state text not null default 'pending' check(state in ('pending','sending','sent','review','cancelled')),
 attempts integer not null default 0, available_at timestamptz default now(), created_at timestamptz default now()
);
alter table public.marketing_events enable row level security;
revoke all on public.marketing_events from public,anon,authenticated;
grant all on public.marketing_events to service_role;
create index marketing_pending on public.marketing_events(available_at) where state='pending';

create function public.queue_marketing() returns trigger language plpgsql security definer set search_path='' as $$
declare inst uuid; event_kind text;
begin
 if tg_table_name='redemptions' then inst:=new.instance_id; event_kind:='redeemed';
 else inst:=new.id; event_kind:='activated'; end if;
 insert into public.marketing_events(id,instance_id,account_id,kind)
 select new.id,i.id,a.id,event_kind from public.coupon_instances i
 join public.coupons c on c.id=i.coupon_id
 join public.connect_accounts a on a.owner_id=c.user_id and a.provider='omnisend'
 where i.id=inst and i.consumer_email is not null and i.email_marketing_opted_in_at is not null
 on conflict(id) do nothing;
 return new;
end $$;
revoke all on function public.queue_marketing() from public,anon,authenticated;
create trigger activated_optin after insert or update of email_marketing_opted_in_at on public.coupon_instances
 for each row execute function public.queue_marketing();
create trigger redeemed_optin after insert on public.redemptions for each row execute function public.queue_marketing();

create function public.finish_creative(p_job uuid,p_owner uuid,p_pieces jsonb)
returns void language plpgsql set search_path='' as $$
begin
 update public.creative_generations set status='ready' where id=p_job and owner_id=p_owner and status='pending';
 if not found or jsonb_array_length(p_pieces) is distinct from 3 then raise exception 'invalid generation'; end if;
 insert into public.coupon_creatives(generation_id,format,path)
 select p_job,x.format,x.path from jsonb_to_recordset(p_pieces) x(format text,path text)
 where x.path=p_owner::text||'/'||p_job::text||'/'||x.format||'.png';
 if (select count(*) from public.coupon_creatives where generation_id=p_job)<>3 then raise exception 'invalid pieces'; end if;
end $$;
revoke all on function public.finish_creative(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.finish_creative(uuid,uuid,jsonb) to service_role;
commit;
