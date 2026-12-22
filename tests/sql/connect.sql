insert into public.connect_accounts(id,owner_id,provider,external_id,label,secret)
values ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','instagram','fixture','test','fixture');
do $$ begin
 begin
  insert into public.connect_posts(account_id,coupon_id)
  values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002');
  raise exception 'cross-owner publication allowed';
 exception when insufficient_privilege then null; end;
 insert into public.connect_posts(account_id,coupon_id)
 values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001');
end $$;
insert into public.connect_accounts(id,owner_id,provider,external_id,label,secret)
values ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','omnisend','fixture','test','fixture');
do $$
declare b uuid:='20000000-0000-4000-8000-000000000002'; v jsonb;
begin
 assert (select count(*) from public.marketing_events)=0;
 v:=public.claim_coupon(b,'Cliente','912345670',repeat('c',64),'contact@example.invalid',null);
 assert (v->>'new_consent')::boolean;
 perform public.claim_coupon(b,'Cliente','912345670',repeat('c',64),'contact@example.invalid',null);
 assert (select count(*) from public.marketing_events where kind='activated')=1;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
 perform public.redeem_coupon((v->>'id')::uuid,b,true,b,null);
 assert (select count(*) from public.marketing_events where kind='redeemed')=1;
end $$;
