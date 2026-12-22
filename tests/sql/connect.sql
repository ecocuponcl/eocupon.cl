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
