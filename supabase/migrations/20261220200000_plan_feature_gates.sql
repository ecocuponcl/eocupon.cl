-- =============================================================================
-- 20261220200000_plan_feature_gates.sql
--
-- Extiende enforce_plan_limits para bloquear en la BD el uso de funcionalidades
-- premium (loyalty, logo) por cuentas Gratis.
--
-- Antes: el trigger solo verificaba el límite mensual de cupones.
-- Ahora: también impide:
--   * loyalty_goal/loyalty_prize en plan Gratis
--   * logo_url en plan Gratis (segunda línea de defensa tras /api/upload-logo)
--
-- RLS de connect_accounts: impide que cuentas Gratis inserten conexiones de
-- Instagram, y que cuentas no-Business inserten conexiones de Jumpseller.
-- Omnisend queda sin restricción de plan.
--
-- Reversible: DROP TRIGGER / DROP POLICY + restaurar versión anterior de la función.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Actualizar enforce_plan_limits: añadir chequeos de loyalty y logo
-- ---------------------------------------------------------------------------
create or replace function public.enforce_plan_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan     text;
  v_trial    timestamptz;
  v_ends     timestamptz;
  v_limit    integer;
  v_used     integer;
  v_month_start timestamptz;
  v_eff_plan text;
begin
  select coalesce(plan_type, 'free'), trial_ends_at, plan_ends_at
    into v_plan, v_trial, v_ends
  from public.profiles
  where id = new.user_id;

  v_plan := coalesce(v_plan, 'free');

  -- Plan de pago vencido → free
  if v_plan in ('pro', 'business')
     and v_ends is not null and v_ends <= now() then
    v_plan := 'free';
  end if;

  -- Trial activo → pro efectivo
  if v_trial is not null and v_trial > now() then
    v_plan := 'pro';
  end if;

  v_eff_plan := v_plan;

  -- -----------------------------------------------------------------------
  -- A) Límite mensual de cupones (igual que antes)
  -- -----------------------------------------------------------------------
  if tg_op = 'INSERT' then
    v_limit := case v_eff_plan
      when 'pro'      then 50
      when 'business' then null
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

  -- -----------------------------------------------------------------------
  -- B) Loyalty: solo Pro y Business (INSERT y UPDATE)
  --
  --    En UPDATE solo se bloquea la ACTIVACIÓN (paso de null a valor): las
  --    filas heredadas con loyalty de antes del gate siguen siendo editables.
  -- -----------------------------------------------------------------------
  if (new.loyalty_goal is not null or new.loyalty_prize is not null)
     and v_eff_plan = 'free'
     and (tg_op = 'INSERT' or old.loyalty_goal is null) then
    raise exception 'La tarjeta de premios requiere plan Pro o superior.'
      using errcode = 'check_violation';
  end if;

  -- -----------------------------------------------------------------------
  -- C) Logo: solo Pro y Business (INSERT y UPDATE)
  --
  --    Segunda línea de defensa tras /api/upload-logo. Misma regla que
  --    loyalty: en UPDATE solo bloquea asignar un logo nuevo; preservar el
  --    valor heredado no impide editar el cupón.
  -- -----------------------------------------------------------------------
  if new.logo_url is not null and v_eff_plan = 'free'
     and (tg_op = 'INSERT' or old.logo_url is null) then
    raise exception 'El logo personalizado requiere plan Pro o superior.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

-- Trigger para INSERT y UPDATE (loyalty y logo aplican en ambos casos)
drop trigger if exists coupons_plan_limits on public.coupons;

create trigger coupons_plan_limits
  before insert or update on public.coupons
  for each row
  execute function public.enforce_plan_limits();

-- Mantener revocación de privilegios directos sobre la función
revoke execute on function public.enforce_plan_limits() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. RLS en connect_accounts: gate de plan por proveedor
--
--    Función auxiliar (SECURITY DEFINER) para leer el plan efectivo sin
--    exponer la tabla profiles al rol anon/authenticated en este contexto.
-- ---------------------------------------------------------------------------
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

  if v_plan in ('pro', 'business')
     and v_ends is not null and v_ends <= now() then
    v_plan := 'free';
  end if;

  if v_trial is not null and v_trial > now() then
    v_plan := 'pro';
  end if;

  return v_plan;
end;
$$;

revoke execute on function public.effective_plan_for(uuid) from public, anon, authenticated;
grant  execute on function public.effective_plan_for(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 3. RLS policies en connect_accounts
--
--    La tabla ya tiene RLS habilitado (20261220045400_connect.sql) y
--    todos los permisos directos de anon/authenticated están revocados:
--    solo service_role puede escribir via db() en el handler de connect.
--
--    Añadimos policies de plan como tercera línea de defensa: si un JWT de
--    usuario llegara al cliente de Supabase con RLS activo (por error de
--    configuración o herramienta externa), la policy bloquea el INSERT.
--    La service_role bypasea RLS y sigue funcionando normalmente.
-- ---------------------------------------------------------------------------
alter table public.connect_accounts enable row level security;

-- Solo el dueño puede leer sus propias cuentas
drop policy if exists connect_accounts_select_own on public.connect_accounts;
create policy connect_accounts_select_own on public.connect_accounts
  for select using (auth.uid() = owner_id);

-- INSERT: plan debe permitir el proveedor
drop policy if exists connect_accounts_insert_plan on public.connect_accounts;
create policy connect_accounts_insert_plan on public.connect_accounts
  for insert with check (
    auth.uid() = owner_id
    and (
      -- Omnisend: sin restricción de plan
      provider = 'omnisend'
      -- Instagram: Pro o Business
      or (provider = 'instagram'
          and effective_plan_for(auth.uid()) in ('pro', 'business'))
      -- Jumpseller: solo Business
      or (provider = 'jumpseller'
          and effective_plan_for(auth.uid()) = 'business')
    )
  );

-- UPDATE: solo el dueño puede actualizar sus propias cuentas
drop policy if exists connect_accounts_update_own on public.connect_accounts;
create policy connect_accounts_update_own on public.connect_accounts
  for update using (auth.uid() = owner_id);

-- DELETE: solo el dueño puede eliminar sus propias cuentas
drop policy if exists connect_accounts_delete_own on public.connect_accounts;
create policy connect_accounts_delete_own on public.connect_accounts
  for delete using (auth.uid() = owner_id);

commit;
