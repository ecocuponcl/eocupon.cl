begin;
create table public.creative_usage(
 generation_id uuid primary key, owner_id uuid not null, period date not null,
 reserved_at timestamptz not null default now()
);
alter table public.creative_usage enable row level security;
revoke all on public.creative_usage from anon,authenticated;
grant all on public.creative_usage to service_role;
create index creative_usage_balance on public.creative_usage(owner_id,period);
create function public.reserve_creative(u uuid,c uuid,p uuid,k uuid,h text,cap int)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
 g creative_generations;
 m date := date_trunc('month',timezone('UTC',now()))::date;
 n int;
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if not exists(select 1 from coupons where id=c and user_id=u) then
   return jsonb_build_object('error',404);
 end if;
 select count(*) into n from creative_usage where owner_id=u and period=m;
 select * into g from creative_generations where owner_id=u and request_key=k;
 if found then
   if g.photo_id<>p or g.offer_hash<>h then return jsonb_build_object('error',409); end if;
   return jsonb_build_object('id',g.id,'status',g.status,'remaining',cap-n);
 end if;
 if n>=cap then return jsonb_build_object('error',429); end if;
 insert into creative_generations(owner_id,coupon_id,photo_id,request_key,offer_hash,version,status)
 values(u,c,p,k,h,(select coalesce(max(version),0)+1 from creative_generations where coupon_id=c),'pending')
 returning * into g;
 insert into creative_usage(generation_id,owner_id,period) values(g.id,u,m);
 return jsonb_build_object('id',g.id,'fresh',true,'remaining',cap-n);
end $$;
revoke all on function public.reserve_creative from public,anon,authenticated;
grant execute on function public.reserve_creative to service_role;
commit;
