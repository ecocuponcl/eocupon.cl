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
do $$
declare a uuid:='10000000-0000-4000-8000-000000000001';
 c uuid:='20000000-0000-4000-8000-000000000001';
 account uuid:=gen_random_uuid(); version_at timestamptz;
begin
 insert into public.connect_accounts(id,owner_id,provider,external_id,label,secret)
 values(account,a,'publora','fixture','Publora','fixture');
 update public.coupons set is_public=true where id=c returning updated_at into version_at;
 insert into public.publora_posts(owner_id,coupon_id,account_id,channel_key,offer_version,scheduled_at)
 values(a,c,account,'channel',version_at,now()+interval '2 minutes');
 begin
  insert into public.publora_posts(owner_id,coupon_id,account_id,channel_key,offer_version,scheduled_at)
  values(a,c,account,'channel',version_at,now()+interval '3 minutes');
  raise exception 'duplicate post allowed';
 exception when unique_violation then null; end;
end $$;

do $$
declare c uuid:='20000000-0000-4000-8000-000000000001'; version_at timestamptz;
begin
 select updated_at into strict version_at from public.coupons where id=c;
 perform public.increment_views(c);
 perform public.increment_shares(c);
 assert (select updated_at=version_at and views>0 and shares_count>0 from public.coupons where id=c);
 update public.coupons set title='Oferta actualizada' where id=c;
 assert (select updated_at>version_at from public.coupons where id=c);
end $$;

-- Fin de la simulación de publicación. Ambos cupones deben ser privados para la prueba HTTP.
update public.coupons set is_public=false where id='20000000-0000-4000-8000-000000000001';
