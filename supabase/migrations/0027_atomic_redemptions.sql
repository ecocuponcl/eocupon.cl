-- One decision for validator preview and confirmation. Deploy the migration
-- before enabling the new handler. Only the backend may supply merchant IDs.
create index if not exists redemptions_instance_date_idx
  on public.redemptions (instance_id, redeemed_at);

create or replace function public.merchant_redeem_coupon(
  p_instance uuid, p_actor uuid, p_confirm boolean, p_notes text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  campaign public.coupons%rowtype;
  instance public.coupon_instances%rowtype;
  recorded public.redemptions%rowtype;
  campaign_id uuid;
  clock_now timestamptz;
  local_now timestamp;
  local_start timestamp;
  local_end timestamp;
  previous timestamptz;
  campaign_total bigint;
  period_key text;
  frequency text;
begin
  select coupon_id into campaign_id from public.coupon_instances where id = p_instance;
  if p_confirm then
    -- Every confirmation in this campaign must take the same lock before counting.
    select * into campaign from public.coupons where id = campaign_id for update;
    select * into instance from public.coupon_instances
      where id = p_instance and coupon_id = campaign_id for update;
  else
    select * into campaign from public.coupons where id = campaign_id;
    select * into instance from public.coupon_instances where id = p_instance and coupon_id = campaign_id;
  end if;

  if campaign.id is null or instance.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if p_actor is null or campaign.user_id is distinct from p_actor then
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;
  clock_now := clock_timestamp();
  if not instance.is_active then
    return jsonb_build_object('ok', false, 'reason', 'inactive');
  end if;
  if instance.expires_at <= clock_now then
    return jsonb_build_object('ok', false, 'reason', 'instance_expired');
  end if;
  if campaign.expires_campaign_at <= clock_now then
    return jsonb_build_object('ok', false, 'reason', 'campaign_expired');
  end if;

  frequency := coalesce(campaign.redemption_period, 'once');
  if coalesce(campaign.loyalty_goal, 0) > 0 or frequency = 'unlimited' then
    period_key := gen_random_uuid()::text;
  elsif frequency in ('daily', 'weekly', 'monthly') then
    local_now := timezone('America/Santiago', clock_now);
    local_start := date_trunc(case frequency when 'daily' then 'day' when 'weekly' then 'week' else 'month' end, local_now);
    local_end := local_start + case frequency when 'daily' then interval '1 day'
      when 'weekly' then interval '1 week' else interval '1 month' end;
    -- Keep existing data meaningful across the change: compare timestamps, not
    -- the old UTC / non-ISO period strings. v2 keys never collide with legacy keys.
    select max(redeemed_at) into previous from public.redemptions
      where instance_id = p_instance
        and redeemed_at >= (local_start at time zone 'America/Santiago')
        and redeemed_at < (local_end at time zone 'America/Santiago');
    period_key := 'v2:' || frequency || ':' || case frequency
      when 'weekly' then to_char(local_start, 'IYYY-"W"IW')
      when 'monthly' then to_char(local_start, 'YYYY-MM')
      else to_char(local_start, 'YYYY-MM-DD') end;
  else
    select max(redeemed_at) into previous from public.redemptions where instance_id = p_instance;
    period_key := 'once';
  end if;
  if previous is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_redeemed',
      'consumer_name', instance.consumer_name, 'last_redeemed_at', previous);
  end if;

  if campaign.max_total_redemptions is not null or p_confirm then
    select count(*) into campaign_total
      from public.redemptions r
      join public.coupon_instances i on i.id = r.instance_id
      where i.coupon_id = campaign.id;
    if campaign.max_total_redemptions is not null
       and campaign_total >= campaign.max_total_redemptions then
      return jsonb_build_object('ok', false, 'reason', 'max_reached');
    end if;
  end if;

  if p_confirm then
    insert into public.redemptions (instance_id, redeemed_by, period, notes, redeemed_at)
    values (p_instance, p_actor, period_key, nullif(left(btrim(p_notes), 500), ''), clock_now)
    on conflict (instance_id, period) do nothing
    returning * into recorded;
    if recorded.id is null then
      return jsonb_build_object('ok', false, 'reason', 'already_redeemed');
    end if;
  end if;

  return jsonb_build_object('ok', true, 'redemption_id', recorded.id, 'redeemed_at', recorded.redeemed_at,
    'consumer_name', instance.consumer_name, 'consumer_phone', instance.consumer_phone,
    'coupon_id', campaign.id, 'coupon_title', campaign.title, 'business_name', campaign.business_name,
    'campaign_total', case when p_confirm then campaign_total + 1 end, 'loyalty_goal', campaign.loyalty_goal,
    'loyalty_prize', campaign.loyalty_prize, 'loyalty_reset_at', instance.loyalty_reset_at);
end;
$$;

-- The API is the only application writer. Prevent a direct PostgREST insert
-- from bypassing the campaign lock or the eligibility checks.
drop policy if exists redemptions_insert_owner on public.redemptions;
revoke insert on public.redemptions from public, anon, authenticated;
revoke execute on function public.merchant_redeem_coupon(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.merchant_redeem_coupon(uuid, uuid, boolean, text) to service_role;
