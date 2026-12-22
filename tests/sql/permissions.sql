do $$
declare a uuid:='10000000-0000-4000-8000-000000000001';
 b uuid:='10000000-0000-4000-8000-000000000002';
 client uuid:=gen_random_uuid();
begin
 insert into public.agent_grants(owner_id,client_id,capabilities) values(a,client,array['read']);
 assert public.authorize_agent_action(a,client,'read','list_coupons');
 assert not public.authorize_agent_action(b,client,'read','list_coupons');
 assert not public.authorize_agent_action(a,client,'publish','publish_to_instagram');
 update public.agent_grants set revoked_at=now() where owner_id=a;
 assert not public.authorize_agent_action(a,client,'read','list_coupons');
 assert (select count(*) from public.agent_actions where owner_id=a)=1;
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 assert exists(select from public.profiles where id=a);
 perform set_config('request.jwt.claims',jsonb_build_object('client_id',client,'sub',a)::text,true);
 assert not exists(select from public.profiles where id=a);
end $$;
do $$ begin
 assert public.check_rate_limit('test',1,60);
 assert not public.check_rate_limit('test',1,60);
 assert not has_function_privilege('anon','public.check_rate_limit(text,bigint,integer)','execute');
end $$;
