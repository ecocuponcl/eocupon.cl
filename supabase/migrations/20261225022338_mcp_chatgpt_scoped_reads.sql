-- Only the registered ChatGPT connector. No caller-supplied owner or dynamic SQL.
create function public.mcp_chatgpt_read_v1(
  operation text, page_offset integer default 0, requested_coupon uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  owner_uid uuid := auth.uid();
  client constant uuid := 'b708dc2a-b80f-4844-9475-f882802c9efa';
  payload jsonb;
begin
  if owner_uid is null or auth.jwt()->>'client_id' is distinct from client::text
     or not exists (
       select 1 from auth.sessions s
       join auth.oauth_consents o on o.user_id=s.user_id and o.client_id=s.oauth_client_id
       join auth.oauth_clients c on c.id=o.client_id
       where s.user_id=owner_uid and s.oauth_client_id=client
         and s.id::text=auth.jwt()->>'session_id'
         and (s.not_after is null or s.not_after > now())
         and o.revoked_at is null and c.deleted_at is null
     ) then
    raise insufficient_privilege using message='Active ChatGPT consent required';
  end if;

  case operation
    when 'get_account' then
      select to_jsonb(p) into payload from (
        select plan_type, trial_ends_at, plan_ends_at, email, business_name
        from public.profiles where id=owner_uid
      ) p;
    when 'list_coupons' then
      if page_offset is null or page_offset < 0 then raise invalid_parameter_value; end if;
      select coalesce(jsonb_agg(to_jsonb(c) - 'created_at' order by c.created_at desc,c.id),'[]'::jsonb)
        into payload from (
          select id,title,business_name,discount_percentage,coupon_code,is_public,expires_campaign_at,created_at
          from public.coupons where user_id=owner_uid
          order by created_at desc,id limit 25 offset page_offset
        ) c;
    when 'get_coupon_metrics' then
      select jsonb_build_object('id',c.id,'views',c.views,'shares_count',c.shares_count,
        'redemptions',(select count(*) from public.redemptions r
          join public.coupon_instances i on i.id=r.instance_id where i.coupon_id=c.id))
        into payload from public.coupons c where c.user_id=owner_uid and c.id=requested_coupon;
    else raise invalid_parameter_value;
  end case;
  return payload;
end;
$$;
revoke all on function public.mcp_chatgpt_read_v1(text,integer,uuid) from public,anon,authenticated;
grant execute on function public.mcp_chatgpt_read_v1(text,integer,uuid) to authenticated;
