begin;

create table public.ecocupon_trial_invites (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  referral_id uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  coupon_code uuid unique,
  coupon_plan text check (coupon_plan in ('pro','business')),
  coupon_email text,
  coupon_expires_at timestamptz,
  email_requested_at timestamptz,
  redeemed_at timestamptz,
  trial_ends_at timestamptz
);
create table public.ecocupon_trial_referrals (
  invitee_id uuid primary key references auth.users(id) on delete cascade,
  referral_id uuid not null references public.ecocupon_trial_invites(referral_id) on delete cascade,
  confirmed_at timestamptz not null default now()
);
create index ecocupon_trial_referrals_referral_idx on public.ecocupon_trial_referrals(referral_id);
alter table public.ecocupon_trial_invites enable row level security;
alter table public.ecocupon_trial_referrals enable row level security;
revoke all on public.ecocupon_trial_invites, public.ecocupon_trial_referrals from public, anon, authenticated;
grant select, insert, update on public.ecocupon_trial_invites, public.ecocupon_trial_referrals to service_role;

-- Only the service role can call this. The definer reads the confirmation flag in auth.users
-- without giving the service role general read access to that table. No dynamic SQL.
create function public.ecocupon_referral_trial(p_user uuid, p_action text,
    p_ref uuid default null, p_coupon uuid default null, p_plan text default null, p_limit integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  account_email text;
  inviter_id uuid;
  inviter_email text;
  invite public.ecocupon_trial_invites%rowtype;
  profile_plan text;
  profile_until timestamptz;
  confirmed boolean;
begin
  select lower(trim(u.email)) into account_email from auth.users u
    where u.id = p_user and u.email_confirmed_at is not null;
  if account_email is null or account_email = '' then
    return jsonb_build_object('ok',false,'reason','unverified');
  end if;

  if p_action = 'accept' then
    select i.owner_id, lower(trim(u.email)) into inviter_id, inviter_email
      from public.ecocupon_trial_invites i join auth.users u on u.id = i.owner_id
      where i.referral_id = p_ref and u.email_confirmed_at is not null;
    if inviter_id is null or inviter_id = p_user or inviter_email = account_email then
      return jsonb_build_object('ok',false,'reason','bad_ref');
    end if;
    insert into public.ecocupon_trial_referrals(invitee_id,referral_id) values (p_user,p_ref)
      on conflict (invitee_id) do nothing;
    if not exists(select 1 from public.ecocupon_trial_referrals
      where invitee_id=p_user and referral_id=p_ref) then
      return jsonb_build_object('ok',false,'reason','duplicate_ref');
    end if;
    return jsonb_build_object('ok',true,'accepted',true);
  end if;

  if p_action in ('start','issue') then
    insert into public.ecocupon_trial_invites(owner_id) values(p_user) on conflict(owner_id) do nothing;
  end if;
  select * into invite from public.ecocupon_trial_invites where owner_id = p_user for update;
  if not found then
    if p_action = 'status' then return jsonb_build_object('ok',true,'confirmed',false); end if;
    return jsonb_build_object('ok',false,'reason','no_referral');
  end if;
  select exists(select 1 from public.ecocupon_trial_referrals where referral_id=invite.referral_id) into confirmed;
  if p_action in ('status','start') then
    return jsonb_build_object('ok',true,'ref',invite.referral_id,'confirmed',confirmed,'active_until',invite.trial_ends_at,'plan',invite.coupon_plan);
  end if;
  if invite.redeemed_at is not null then
    if p_action = 'redeem' and invite.coupon_code = p_coupon and invite.coupon_email = account_email then
      return jsonb_build_object('ok',true,'active_until',invite.trial_ends_at,'plan',invite.coupon_plan);
    end if;
    return jsonb_build_object('ok',false,'reason','redeemed');
  end if;
  select plan_type, plan_ends_at into profile_plan, profile_until
    from public.profiles where id=p_user for update;
  if not found then return jsonb_build_object('ok',false,'reason','no_profile'); end if;
  if coalesce(profile_plan,'free') <> 'free' and (profile_until is null or profile_until > now()) then
    return jsonb_build_object('ok',false,'reason','active_plan');
  end if;

  if p_action = 'issue' then
    if p_plan is null or p_plan not in ('pro','business') or p_limit is null or p_limit not between 1 and 9999 then
      return jsonb_build_object('ok',false,'reason','invalid_plan');
    end if;
    if invite.email_requested_at > now() - interval '2 minutes' then
      return jsonb_build_object('ok',false,'reason','cooldown');
    end if;
    if invite.coupon_code is not null and invite.coupon_expires_at > now()
      and invite.coupon_email = account_email and invite.coupon_plan is distinct from p_plan then
      return jsonb_build_object('ok',false,'reason','plan_selected');
    end if;
    if invite.coupon_expires_at is null or invite.coupon_expires_at <= now() then
      -- Reservations plus activated trials are capped globally, including parallel requests.
      perform pg_advisory_xact_lock(463120260);
      if (select count(*) from public.ecocupon_trial_invites
          where redeemed_at is not null or coupon_expires_at > now()) >= p_limit then
        return jsonb_build_object('ok',false,'reason','campaign_full');
      end if;
    end if;
    if invite.coupon_code is null or invite.coupon_expires_at <= now() or invite.coupon_email is distinct from account_email then
      invite.coupon_code := gen_random_uuid();
      invite.coupon_expires_at := now() + interval '168 hours';
      invite.coupon_plan := p_plan;
    end if;
    update public.ecocupon_trial_invites
      set coupon_code=invite.coupon_code, coupon_email=account_email, coupon_plan=invite.coupon_plan,
        coupon_expires_at=invite.coupon_expires_at, email_requested_at=now()
      where owner_id=p_user;
    return jsonb_build_object('ok',true,'code',invite.coupon_code,'email',account_email,'expires_at',invite.coupon_expires_at,'plan',invite.coupon_plan);
  elsif p_action = 'redeem' then
    if p_coupon is null or p_coupon is distinct from invite.coupon_code
      or invite.coupon_expires_at is null or invite.coupon_expires_at <= now()
      or invite.coupon_email is distinct from account_email or invite.coupon_plan is null then
      return jsonb_build_object('ok',false,'reason','invalid_coupon');
    end if;
    invite.trial_ends_at := now() + interval '720 hours';
    update public.profiles set plan_type=invite.coupon_plan,plan_ends_at=invite.trial_ends_at,updated_at=now() where id=p_user;
    update public.ecocupon_trial_invites set redeemed_at=now(),trial_ends_at=invite.trial_ends_at where owner_id=p_user;
    return jsonb_build_object('ok',true,'active_until',invite.trial_ends_at,'plan',invite.coupon_plan);
  end if;
  return jsonb_build_object('ok',false,'reason','invalid_action');
end
$$;
revoke all on function public.ecocupon_referral_trial(uuid,text,uuid,uuid,text,integer) from public, anon, authenticated;
grant execute on function public.ecocupon_referral_trial(uuid,text,uuid,uuid,text,integer) to service_role;
commit;
