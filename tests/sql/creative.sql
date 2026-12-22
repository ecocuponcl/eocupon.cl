do $$
declare
 a uuid:='10000000-0000-4000-8000-000000000001';
 b uuid:='10000000-0000-4000-8000-000000000002';
 coupon uuid:='20000000-0000-4000-8000-000000000001';
 photo uuid:=gen_random_uuid(); request_key uuid:=gen_random_uuid();
 job uuid; pieces jsonb;
begin
 insert into public.creative_photos(id,owner_id,coupon_id,path) values(photo,a,coupon,'fixture.png');
 assert public.reserve_creative(b,coupon,photo,request_key,'offer',1)->>'error'='404';
 job:=(public.reserve_creative(a,coupon,photo,request_key,'offer',1)->>'id')::uuid;
 assert (public.reserve_creative(a,coupon,photo,request_key,'offer',1)->>'id')::uuid=job;
 assert public.reserve_creative(a,coupon,photo,gen_random_uuid(),'offer',1)->>'error'='429';
 begin
   perform public.finish_creative(job,a,'[]');
   raise exception 'Invalid result accepted';
 exception when raise_exception then assert sqlerrm='invalid generation'; end;
 assert (select status from public.creative_generations where id=job)='pending';
 select jsonb_agg(jsonb_build_object('format',f,'path',a::text||'/'||job::text||'/'||f||'.png'))
 into pieces from unnest(array['square','feed','story']) as f;
 perform public.finish_creative(job,a,pieces);
 assert (select count(*) from public.coupon_creatives where generation_id=job)=3;
 assert (select status from public.creative_generations where id=job)='ready';
end $$;

update public.creative_generations set status='saved' where offer_hash='offer';
insert into public.creative_links(piece_id,token_hash)
 select id,'fixture' from public.coupon_creatives where format='square';
