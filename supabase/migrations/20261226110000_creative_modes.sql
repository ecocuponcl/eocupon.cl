begin;

-- Iteración 02 · modalidades de Creative.
-- 1) creative_photos.source distingue la fotografía propia, la importada por
--    el comercio y la tomada del catálogo conectado.
-- 2) creative_generations.mode distingue la composición automática local
--    (sin IA) de la generación de fondo con proveedor de pago.
-- 3) reserve_creative acepta el modo y lo persiste. La cuota sigue aplicando
--    a ambas modalidades: nada habilita consumo ilimitado.

alter table public.creative_photos
  add column if not exists source text not null default 'upload';
alter table public.creative_photos
  drop constraint if exists creative_photos_source_check;
alter table public.creative_photos
  add constraint creative_photos_source_check
    check (source in ('upload','catalog','import'));

alter table public.creative_generations
  add column if not exists mode text not null default 'compose';
alter table public.creative_generations
  drop constraint if exists creative_generations_mode_check;
alter table public.creative_generations
  add constraint creative_generations_mode_check
    check (mode in ('compose','ai'));

create or replace function public.reserve_creative(
  u uuid, c uuid, p uuid, k uuid, h text, cap int, m text default 'compose'
) returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
 g creative_generations;
 m_date date := date_trunc('month',timezone('UTC',now()))::date;
 n int;
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if not exists(select 1 from coupons where id=c and user_id=u) then
   return jsonb_build_object('error',404);
 end if;
 if m is null or m not in ('compose','ai') then
   return jsonb_build_object('error',400);
 end if;
 select count(*) into n from creative_usage where owner_id=u and period=m_date;
 select * into g from creative_generations where owner_id=u and request_key=k;
 if found then
   if g.photo_id<>p or g.offer_hash<>h or g.mode<>m then return jsonb_build_object('error',409); end if;
   return jsonb_build_object('id',g.id,'status',g.status,'remaining',cap-n);
 end if;
 if n>=cap then return jsonb_build_object('error',429); end if;
 insert into creative_generations(owner_id,coupon_id,photo_id,request_key,offer_hash,version,status,mode)
 values(u,c,p,k,h,(select coalesce(max(version),0)+1 from creative_generations where coupon_id=c),'pending',m)
 returning * into g;
 insert into creative_usage(generation_id,owner_id,period) values(g.id,u,m_date);
 return jsonb_build_object('id',g.id,'fresh',true,'remaining',cap-n);
end $$;
revoke all on function public.reserve_creative(uuid,uuid,uuid,uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.reserve_creative(uuid,uuid,uuid,uuid,text,integer,text) to service_role;
commit;
