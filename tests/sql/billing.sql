-- Exclusivo para el contenedor temporal de tests/database.sh
insert into auth.users(id,email) values
 ('10000000-0000-4000-8000-000000000001','a@example.invalid'),
 ('10000000-0000-4000-8000-000000000002','b@example.invalid');
update public.profiles set plan_type='business',trial_ends_at=now()+interval '3 days',
 flow_customer_id='cust',flow_subscription_id='sub',flow_plan='business',billing_period='mensual'
 where id='10000000-0000-4000-8000-000000000001';
create function public.fail_test_activation() returns trigger language plpgsql as $$
begin raise exception 'interrupted'; end $$;
create trigger interrupted before update on public.profiles for each row execute function public.fail_test_activation();
do $$
declare u uuid := '10000000-0000-4000-8000-000000000001';
begin
 assert public.effective_plan_for(u)='business';
 begin
   perform public.apply_flow_invoice(7,u,'cust','sub',12,'business','mensual','2099-02-01',29900,'sf7');
   raise exception 'expected failure';
 exception when raise_exception then assert sqlerrm='interrupted'; end;
 assert not exists(select from public.flow_payments where flow_order=7);
end $$;
drop trigger interrupted on public.profiles;
drop function public.fail_test_activation();
do $$
declare u uuid := '10000000-0000-4000-8000-000000000001';
begin
 assert public.apply_flow_invoice(7,u,'cust','sub',12,'business','mensual','2099-02-01',29900,'sf7')='applied';
 assert public.apply_flow_invoice(7,u,'cust','sub',12,'business','mensual','2099-02-01',29900,'sf7')='duplicate';
 assert public.apply_flow_invoice(6,u,'cust','sub',11,'business','mensual','2099-01-01',29900,'sf6')='historical';
 assert (select plan_ends_at from public.profiles where id=u)='2099-02-01'::timestamptz;
 assert not has_function_privilege('authenticated','public.apply_flow_invoice(bigint,uuid,text,text,bigint,text,text,timestamptz,integer,text)','execute');
end $$;
do $$
declare u uuid:='10000000-0000-4000-8000-000000000002'; intent uuid:=gen_random_uuid();
begin
 update public.profiles set flow_customer_id='customer2' where id=u;
 insert into public.flow_intents(id,user_id,customer_id,plan,period,plan_id,amount,token_hash)
 values(intent,u,'customer2','pro','mensual','pro-month',9000,'test-only');
 assert (select flow_plan from public.profiles where id=u) is null;
 assert public.claim_flow_intent(intent,null);
 assert not public.claim_flow_intent(intent,null);
 perform public.link_flow_contract(intent,'sid2',null);
 assert (select flow_subscription_id from public.profiles where id=u)='sid2';
 assert (select plan_type from public.profiles where id=u)='free';
end $$;

-- La renovación y el reenvío de la primera orden no duplican ni acortan el servicio.
do $$
declare u uuid:='10000000-0000-4000-8000-000000000001';
begin
 assert public.apply_flow_invoice(8,u,'cust','sub',13,'business','mensual','2099-03-01',29900,'sf8')='applied';
 assert public.apply_flow_invoice(7,u,'cust','sub',12,'business','mensual','2099-02-01',29900,'sf7')='duplicate';
 assert (select plan_ends_at from public.profiles where id=u)='2099-03-01'::timestamptz;
 assert (select count(*) from public.flow_payments where subscription_id='sub')=3;
end $$;
