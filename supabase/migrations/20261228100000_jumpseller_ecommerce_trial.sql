-- =============================================================================
-- 20261228100000_jumpseller_ecommerce_trial.sql
--
-- Prueba Ecommerce de 30 días para comerciantes que conectan Jumpseller.
--
-- Contexto:
--   Un comercio con plan Emprendedor (pro) puede autorizar su tienda Jumpseller
--   en /integraciones. La instalación tiene éxito y la cuenta queda en
--   connect_accounts con provider='jumpseller'. Sin embargo, assertProviderPlan
--   en app/api/connect/[...path]/route.ts requiere plan 'business' para iniciar
--   el flujo OAuth de Jumpseller.
--
--   Decisión comercial aprobada 2026-12-28:
--     - Si el comercio tiene plan pro (Emprendedor) activo o en prueba, y no
--       tiene plan business vigente, se le otorga una prueba de 30 días de
--       Ecommerce al conectar exitosamente Jumpseller.
--     - La prueba se otorga una única vez por usuario (idempotente).
--     - No reemplaza ni interrumpe suscripciones pagadas vigentes.
--     - No genera cobro ni requiere tarjeta.
--     - Al vencer la prueba, el plan vuelve a pro (si tenía suscripción activa)
--       o a free (si no tiene suscripción).
--     - La función es security definer y solo la llama service_role desde el
--       handler de Next.js (app/api/connect/[...path]/route.ts).
--
-- Implementación:
--   Nueva tabla:  jumpseller_ecommerce_trials  — registro de auditoría
--   Nueva función: grant_jumpseller_ecommerce_trial(p_user uuid) → jsonb
--
-- El handler llama esta función DESPUÉS de un sync exitoso de Jumpseller,
-- no antes, para garantizar que la conexión es real.
-- =============================================================================

-- ── Tabla de auditoría ────────────────────────────────────────────────────────
create table if not exists public.jumpseller_ecommerce_trials (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  granted_at    timestamptz not null default now(),
  trial_ends_at timestamptz not null,
  source        text not null default 'jumpseller_connect'
    check (source in ('jumpseller_connect', 'manual_grant'))
);

alter table public.jumpseller_ecommerce_trials enable row level security;
revoke all on public.jumpseller_ecommerce_trials from public, anon, authenticated;
grant all on public.jumpseller_ecommerce_trials to service_role;

comment on table public.jumpseller_ecommerce_trials is
  'Registro de pruebas Ecommerce de 30 días otorgadas al conectar Jumpseller. '
  'Una fila por usuario (idempotente). Solo escribe service_role desde el handler de connect.';

-- ── Función de otorgamiento ───────────────────────────────────────────────────
create or replace function public.grant_jumpseller_ecommerce_trial(p_user uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_plan_type   text;
  v_plan_ends   timestamptz;
  v_trial_ends  timestamptz;
  v_new_end     timestamptz;
begin
  -- ── 1. Leer perfil actual ───────────────────────────────────────────────
  select coalesce(plan_type, 'free'), plan_ends_at, trial_ends_at
    into v_plan_type, v_plan_ends, v_trial_ends
    from public.profiles
   where id = p_user
     for update;              -- bloquear fila para evitar doble otorgamiento

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_profile');
  end if;

  -- ── 2. No otorgar si ya tiene plan business o agencia vigente ───────────
  if v_plan_type in ('business', 'agencia')
     and v_plan_ends is not null
     and v_plan_ends > now() then
    return jsonb_build_object(
      'ok',       false,
      'reason',   'active_paid_plan',
      'plan',     v_plan_type,
      'ends_at',  v_plan_ends
    );
  end if;

  -- ── 3. No otorgar si ya recibió esta prueba ─────────────────────────────
  if exists (
    select 1 from public.jumpseller_ecommerce_trials
     where user_id = p_user
  ) then
    select trial_ends_at into v_new_end
      from public.jumpseller_ecommerce_trials
     where user_id = p_user;
    return jsonb_build_object(
      'ok',           false,
      'reason',       'already_granted',
      'trial_ends_at', v_new_end
    );
  end if;

  -- ── 4. Otorgar prueba de 30 días de Ecommerce ───────────────────────────
  v_new_end := now() + interval '30 days';

  -- Escribir en tabla de auditoría (idempotente por PK)
  insert into public.jumpseller_ecommerce_trials (user_id, trial_ends_at)
  values (p_user, v_new_end)
  on conflict (user_id) do nothing;

  -- Actualizar el perfil:
  --   plan_type   = 'business'
  --   plan_ends_at = ahora + 30 días
  --   trial_ends_at: limpiar la prueba de 7 días de bienvenida si aún está activa
  --     para que no tape el plan business que acabamos de otorgar (coherente con
  --     la precedencia de effectivePlan: plan vigente > trial).
  update public.profiles
     set plan_type    = 'business',
         plan_ends_at = v_new_end,
         trial_ends_at = case
           when trial_ends_at is not null and trial_ends_at > now()
           then now()   -- adelantar expiración del trial de bienvenida
           else trial_ends_at
         end,
         updated_at   = now()
   where id = p_user;

  return jsonb_build_object(
    'ok',           true,
    'plan',         'business',
    'trial_ends_at', v_new_end,
    'days',         30,
    'source',       'jumpseller_connect'
  );
end;
$$;

revoke all   on function public.grant_jumpseller_ecommerce_trial(uuid) from public, anon, authenticated;
grant execute on function public.grant_jumpseller_ecommerce_trial(uuid) to service_role;

comment on function public.grant_jumpseller_ecommerce_trial(uuid) is
  'Otorga una prueba de 30 días de Ecommerce al conectar Jumpseller por primera vez. '
  'Idempotente: si ya fue otorgada o hay plan business vigente, devuelve ok:false sin efecto. '
  'Solo ejecuta service_role desde el handler de connect de Next.js.';
