-- 20261227200000_fix_effective_plan_precedence.sql
--
-- Corrige la precedencia del plan efectivo:
--   ANTES: trial_ends_at se evaluaba PRIMERO, ocultando un plan business/agencia
--          activo (un usuario con business + trial veía plan efectivo = "pro").
--   AHORA: plan de pago vigente (plan_type + plan_ends_at en el futuro) tiene
--          prioridad sobre el trial. El trial solo se activa si no hay plan de
--          pago vigente.
--
-- También añade 'agencia' al check de plan_ends_at en enforce_plan_limits,
-- que solo tenía 'pro' | 'business'.
--
-- Compatible con la corrección de lib/plans.ts en el commit rc1(iter5+).

-- ─── 1. effective_plan_for ────────────────────────────────────────────────────

create or replace function public.effective_plan_for(user_uuid uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan  text;
  v_trial timestamptz;
  v_ends  timestamptz;
begin
  select coalesce(plan_type, 'free'), trial_ends_at, plan_ends_at
    into v_plan, v_trial, v_ends
  from public.profiles
  where id = user_uuid;

  v_plan := coalesce(v_plan, 'free');

  -- Plan de pago activo: tiene precedencia sobre el trial.
  if v_plan in ('pro', 'business', 'agencia')
     and v_ends is not null and v_ends > now() then
    return v_plan;
  end if;

  -- Plan de pago vencido.
  if v_plan in ('pro', 'business', 'agencia')
     and v_ends is not null and v_ends <= now() then
    v_plan := 'free';
  end if;

  -- Trial de onboarding: solo otorga 'pro', nunca business ni agencia.
  if v_trial is not null and v_trial > now() then
    return 'pro';
  end if;

  return v_plan;
end;
$$;

revoke execute on function public.effective_plan_for(uuid) from public, anon, authenticated;
grant  execute on function public.effective_plan_for(uuid) to service_role;

-- ─── 2. enforce_plan_limits ───────────────────────────────────────────────────

create or replace function public.enforce_plan_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan        text;
  v_trial       timestamptz;
  v_ends        timestamptz;
  v_eff_plan    text;
  v_limit       integer;
  v_used        integer;
  v_month_start timestamptz;
begin
  select coalesce(plan_type, 'free'), trial_ends_at, plan_ends_at
    into v_plan, v_trial, v_ends
  from public.profiles
  where id = new.user_id;

  v_plan := coalesce(v_plan, 'free');

  -- Misma lógica de precedencia que effective_plan_for:
  if v_plan in ('pro', 'business', 'agencia')
     and v_ends is not null and v_ends > now() then
    v_eff_plan := v_plan;
  elsif v_plan in ('pro', 'business', 'agencia')
     and v_ends is not null and v_ends <= now() then
    v_eff_plan := case when v_trial is not null and v_trial > now() then 'pro' else 'free' end;
  elsif v_trial is not null and v_trial > now() then
    v_eff_plan := 'pro';
  else
    v_eff_plan := v_plan;
  end if;

  -- ── A) Límite mensual de cupones ────────────────────────────────────────
  if tg_op = 'INSERT' then
    v_limit := case v_eff_plan
      when 'pro'      then 50
      when 'business' then null
      when 'agencia'  then null
      else 3
    end;

    if v_limit is not null then
      v_month_start :=
        date_trunc('month', now() at time zone 'America/Santiago')
        at time zone 'America/Santiago';

      select count(*) into v_used
      from public.coupons
      where user_id = new.user_id
        and created_at >= v_month_start;

      if v_used >= v_limit then
        raise exception 'Límite del plan alcanzado: % cupones por mes.', v_limit
          using errcode = 'check_violation';
      end if;
    end if;
  end if;

  -- ── B) Tarjeta de premios: solo Pro, Business, Agencia ──────────────────
  if (new.loyalty_goal is not null or new.loyalty_prize is not null)
     and v_eff_plan = 'free'
     and (tg_op = 'INSERT' or old.loyalty_goal is null) then
    raise exception 'La tarjeta de premios requiere plan Pro o superior.'
      using errcode = 'check_violation';
  end if;

  -- ── C) Logo: solo Pro, Business, Agencia ───────────────────────────────
  if new.logo_url is not null and v_eff_plan = 'free'
     and (tg_op = 'INSERT' or old.logo_url is null) then
    raise exception 'El logo personalizado requiere plan Pro o superior.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_plan_limits() from public, anon, authenticated;
