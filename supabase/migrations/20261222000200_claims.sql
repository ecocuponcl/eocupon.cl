begin;
alter table public.coupons add column campaign_redemption_limit integer check(campaign_redemption_limit>0);
comment on column public.coupons.max_total_redemptions is 'Máximo por instancia durante su vida útil';
comment on column public.coupons.campaign_redemption_limit is 'Máximo acumulado entre todas las instancias';
alter table public.redemptions add column request_id uuid;
create unique index redemption_requests on public.redemptions(instance_id,request_id) where request_id is not null;
alter table public.coupon_instances add column claim_hash text;
create unique index instance_claim_keys on public.coupon_instances(coupon_id,claim_hash) where claim_hash is not null;
create function public.normal_phone(value text) returns text language sql immutable as $$
  select case when length(n)=9 then '56'||n else nullif(n,'') end
  from (select regexp_replace(value,'[^0-9]','','g') n) t
$$;
-- Mantiene las filas antiguas intactas. Las nuevas reclamaciones pasan por el bloqueo del cupón.
create index instance_phone on public.coupon_instances(coupon_id,public.normal_phone(consumer_phone)) where is_active;
create unique index instance_new_phone on public.coupon_instances(coupon_id,public.normal_phone(consumer_phone))
 where is_active and claim_hash is not null;
revoke insert,update,delete on public.coupon_instances,public.redemptions from public,anon,authenticated;

create function public.claim_coupon(p_coupon uuid,p_name text,p_phone text,p_key text,p_email text,p_visit uuid)
returns jsonb language plpgsql set search_path='' as $$
declare
 c public.coupons; i public.coupon_instances; phone text:=public.normal_phone(p_phone);
 reused boolean:=false; consent boolean:=false;
begin
 select * into c from public.coupons where id=p_coupon for update;
 if not found or c.expires_campaign_at<=clock_timestamp() then return '{"code":"expired"}'; end if;
 if p_key is null or p_key !~ '^[0-9a-f]{64}$' or length(trim(p_name)) not between 2 and 100
    or phone is not null and length(phone) not between 8 and 15 then return '{"code":"invalid"}'; end if;
 select * into i from public.coupon_instances where coupon_id=p_coupon and claim_hash=p_key;
 if found then
   if not i.is_active or i.expires_at<=clock_timestamp() then return '{"code":"expired"}'; end if;
   reused:=true;
 else
   if phone is not null then
     update public.coupon_instances set is_active=false where coupon_id=p_coupon and is_active
      and public.normal_phone(consumer_phone)=phone and expires_at<=clock_timestamp();
     if exists(select from public.coupon_instances where coupon_id=p_coupon and is_active
      and public.normal_phone(consumer_phone)=phone) then return '{"code":"existing"}'; end if;
   end if;
   insert into public.coupon_instances(coupon_id,consumer_name,consumer_phone,claim_hash)
    values(p_coupon,trim(p_name),phone,p_key) returning * into i;
 end if;
 if p_email is not null and i.consumer_email is null then
   update public.coupon_instances set consumer_email=p_email,email_marketing_opted_in_at=clock_timestamp()
    where id=i.id returning * into i;
   consent:=true;
 end if;
 if p_visit is not null and not exists(select from public.connect_visits where instance_id=i.id) then
   insert into public.connect_visits(id,coupon_id,channel,instance_id) values(p_visit,p_coupon,'direct',i.id)
   on conflict(id) do update set instance_id=i.id where connect_visits.coupon_id=p_coupon and connect_visits.instance_id is null;
 end if;
 return jsonb_build_object('id',i.id,'coupon_id',i.coupon_id,'consumer_name',i.consumer_name,
   'activated_at',i.activated_at,'expires_at',i.expires_at,'reactivated',reused,'new_consent',consent,
   'consent_at',i.email_marketing_opted_in_at);
end $$;
revoke all on function public.claim_coupon(uuid,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.claim_coupon(uuid,text,text,text,text,uuid) to service_role;

create function public.coupon_period(kind text,instant timestamptz)
returns text language sql stable set search_path='' as $$
 select case kind when 'unlimited' then null
   when 'daily' then to_char(local_time,'YYYY-"D"DDD')
   when 'monthly' then to_char(local_time,'YYYY-MM')
   when 'weekly' then to_char(local_time,'IYYY-"W"IW')
   else 'once' end from (select instant at time zone 'America/Santiago' local_time) d
$$;

create function public.redeem_coupon(p_instance uuid,p_coupon uuid,p_confirm boolean,p_request uuid,p_notes text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 c public.coupons; i public.coupon_instances; r public.redemptions;
 k text; instant timestamptz; kind text;
begin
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
    and (period=k or public.coupon_period(kind,redeemed_at)=k) order by redeemed_at desc limit 1;
   if found then return jsonb_build_object('code','already_redeemed','last_redeemed_at',r.redeemed_at); end if;
 end if;
 if (c.max_total_redemptions is not null and
     (select count(*) from public.redemptions where instance_id=i.id)>=c.max_total_redemptions)
    or (c.campaign_redemption_limit is not null and
     (select count(*) from public.redemptions x join public.coupon_instances y on y.id=x.instance_id
       where y.coupon_id=c.id)>=c.campaign_redemption_limit) then return '{"code":"max_reached"}'; end if;
 if not p_confirm then return '{"valid":true}'; end if;
 insert into public.redemptions(instance_id,redeemed_by,redeemed_at,period,notes,request_id)
 values(i.id,auth.uid(),instant,coalesce(k,gen_random_uuid()::text),left(trim(p_notes),500),p_request)
 returning * into r;
 return jsonb_build_object('id',r.id,'redeemed_at',r.redeemed_at);
end $$;
revoke all on function public.redeem_coupon(uuid,uuid,boolean,uuid,text) from public,anon;
grant execute on function public.redeem_coupon(uuid,uuid,boolean,uuid,text) to authenticated;
commit;
