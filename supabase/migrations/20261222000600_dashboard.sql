begin;
-- Las altas y bajas de leads se tramitan exclusivamente desde el servidor.
revoke all on public.program_leads from public, anon, authenticated;
grant select,insert,update on public.program_leads to service_role;
-- Las páginas públicas consultan cupones, no datos privados de clientes.
revoke all on public.profiles,public.coupon_instances,public.redemptions from public,anon;
-- Las RPC con privilegios del propietario no dependen de RLS.
create schema if not exists ecocupon_internal;
revoke all on schema ecocupon_internal from public,anon,authenticated;
alter function public.reset_loyalty_card(uuid) set schema ecocupon_internal;
alter function public.redeem_plan_code(text) set schema ecocupon_internal;
revoke all on function ecocupon_internal.reset_loyalty_card(uuid),ecocupon_internal.redeem_plan_code(text)
 from public,anon,authenticated;

create function public.reset_loyalty_card(p_instance_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'client_id' is not null then raise insufficient_privilege; end if;
 return ecocupon_internal.reset_loyalty_card(p_instance_id);
end $$;
create function public.redeem_plan_code(p_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'client_id' is not null then raise insufficient_privilege; end if;
 return ecocupon_internal.redeem_plan_code(p_code);
end $$;
revoke all on function public.reset_loyalty_card(uuid),public.redeem_plan_code(text) from public,anon;
grant execute on function public.reset_loyalty_card(uuid),public.redeem_plan_code(text) to authenticated;

create policy dashboard_session_only on public.connect_accounts as restrictive for all to authenticated
 using ((select nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'client_id') is null)
 with check ((select nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'client_id') is null);

-- El periodo guardado antes de la transición podía estar en UTC.
-- La fecha de la operación es autoritativa. Conservar el índice único y el historial.
create or replace function public.redeem_coupon(p_instance uuid,p_coupon uuid,p_confirm boolean,p_request uuid,p_notes text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 c public.coupons; i public.coupon_instances; r public.redemptions;
 k text; instant timestamptz; kind text;
begin
 if nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'client_id' is not null then raise insufficient_privilege; end if;
 select * into c from public.coupons where user_id=auth.uid() and id=p_coupon for update;
 if not found then return '{"code":"unavailable"}'; end if;
 select * into i from public.coupon_instances where id=p_instance and coupon_id=c.id for update;
 if not found then return '{"code":"unavailable"}'; end if;
 select * into r from public.redemptions where instance_id=i.id and request_id=p_request;
 if found then return jsonb_build_object('id',r.id,'redeemed_at',r.redeemed_at,'replayed',true); end if;
 instant:=clock_timestamp();
 if not i.is_active or i.expires_at<=instant or c.expires_campaign_at<=instant then return '{"code":"expired"}'; end if;
 kind:=case when c.loyalty_goal is not null then 'unlimited' else coalesce(c.redemption_period,'once') end;
 k:=public.coupon_period(kind,instant);
 if k is not null then
   select * into r from public.redemptions where instance_id=i.id
    and public.coupon_period(kind,redeemed_at)=k order by redeemed_at desc limit 1;
   if found then return jsonb_build_object('code','already_redeemed','last_redeemed_at',r.redeemed_at); end if;
 end if;
 if (c.max_total_redemptions is not null and
     (select count(*) from public.redemptions where instance_id=i.id)>=c.max_total_redemptions)
    or (c.campaign_redemption_limit is not null and
     (select count(*) from public.redemptions x join public.coupon_instances y on y.id=x.instance_id
       where y.coupon_id=c.id)>=c.campaign_redemption_limit) then return '{"code":"max_reached"}'; end if;
 if not p_confirm then return '{"valid":true}'; end if;
 insert into public.redemptions(instance_id,redeemed_by,redeemed_at,period,notes,request_id)
 values(i.id,auth.uid(),instant,coalesce('cl:'||k,gen_random_uuid()::text),left(trim(p_notes),500),p_request)
 returning * into r;
 return jsonb_build_object('id',r.id,'redeemed_at',r.redeemed_at);
end $$;
revoke all on function public.redeem_coupon(uuid,uuid,boolean,uuid,text) from public,anon;
grant execute on function public.redeem_coupon(uuid,uuid,boolean,uuid,text) to authenticated;
-- Las vistas y compartidos no son versiones nuevas de una oferta en Publora.
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='coupons' and
    (to_jsonb(new)-array['views','shares_count','updated_at']) =
    (to_jsonb(old)-array['views','shares_count','updated_at']) then
    new.updated_at:=old.updated_at;
 else
    new.updated_at:=now();
 end if;
 return new;
end $$;
commit;
