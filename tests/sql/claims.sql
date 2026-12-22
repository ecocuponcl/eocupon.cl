do $$ begin
 assert public.coupon_period('weekly','2026-12-19 12:00Z')='2026-W51';
 assert public.coupon_period('weekly','2026-12-21 12:00Z')='2026-W52';
 assert public.coupon_period('monthly','2027-01-01 01:00Z')='2026-12';
 assert public.coupon_period('weekly','2027-01-01 01:00Z')='2026-W53';
 assert public.coupon_period('daily','2027-01-01 01:00Z')='2026-D365';
end $$;
insert into public.coupons(id,user_id,title,business_name,coupon_code,discount_percentage,redemption_period,campaign_redemption_limit)
values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Prueba','A','A',15,'unlimited',1),
('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Prueba','B','B',20,'once',null);
do $$
declare a uuid:='20000000-0000-4000-8000-000000000001';
 b uuid:='20000000-0000-4000-8000-000000000002';
 v jsonb; r jsonb;
begin
 v:=public.claim_coupon(b,'Cliente','912345678',repeat('a',64),null,null);
 assert (public.claim_coupon(b,'Cliente','+56 912345678',repeat('b',64),null,null)->>'code')='existing';
 assert (public.claim_coupon(b,'Cliente','912345678',repeat('a',64),null,null)->>'id')=v->>'id';
 assert not exists(select from public.coupon_instances where consumer_email is not null);
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
 r:=public.redeem_coupon((v->>'id')::uuid,b,true,b,null);
 assert r->>'id' is not null;
 assert (public.redeem_coupon((v->>'id')::uuid,b,true,b,null)->>'replayed')='true';
 assert (public.redeem_coupon((v->>'id')::uuid,b,true,a,null)->>'code')='already_redeemed';
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
 set local role authenticated;
 assert not exists(select from public.coupons where id=b);
 assert not exists(select from public.coupon_instances where coupon_id=b);
 assert (public.redeem_coupon((v->>'id')::uuid,b,true,null,null)->>'code')='unavailable';
 assert not has_table_privilege('authenticated','public.redemptions','INSERT');
 update public.coupons set title='Invalid' where id=b;
 assert not found;
end $$;

-- Una antigua etiqueta UTC no bloquea por sí sola el periodo chileno actual.
do $$
declare
 b uuid:='20000000-0000-4000-8000-000000000002';
 i uuid; request uuid:=gen_random_uuid();
begin
 select id into strict i from public.coupon_instances where coupon_id=b;
 update public.coupons set redemption_period='daily' where id=b;
 update public.redemptions set redeemed_at=now()-interval '2 days',
   period=public.coupon_period('daily',now()) where instance_id=i;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
 assert public.redeem_coupon(i,b,true,request,null)->>'id' is not null;
 assert public.redeem_coupon(i,b,true,request,null)->>'replayed'='true';
 assert public.redeem_coupon(i,b,true,gen_random_uuid(),null)->>'code'='already_redeemed';
 update public.coupons set redemption_period='once' where id=b;
end $$;
