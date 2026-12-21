-- =============================================================================
-- 20261221093000_commercial_model_publora.sql
--
-- Nuevo modelo comercial de Ecocupon (2026-12-21):
--   Plan Instagram  → slug interno 'pro'      ($9.900/mes)
--   Plan Jumpseller → slug interno 'business' ($29.900/mes)
--   Plan Agencia    → slug interno 'agencia'  ($59.900/mes, habilitación pendiente)
--   'free' deja de ser oferta pública; permanece como estado interno
--   (sin suscripción, prueba vencida) con los mismos topes de siempre.
--
-- Publora pasa a ser la infraestructura de publicación social. Se agregan las
-- tablas backend-only de cuentas y publicaciones por comercio, con topes
-- controlados desde Ecocupon (espejo del Starter de Publora: 15 publicaciones
-- al mes, 3 programadas simultáneas, horizonte de 7 días, 3 cuentas sociales).
--
-- Omnisend no se elimina: queda operativo en backend y oculto en la interfaz
-- salvo OMNISEND_VISIBLE=true.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. plan_codes: admitir el plan Agencia
-- ---------------------------------------------------------------------------
do $$
declare c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.plan_codes'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%plan%'
  loop
    execute format('alter table public.plan_codes drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.plan_codes
  add constraint plan_codes_plan_check
  check (plan in ('pro', 'business', 'agencia'));

-- ---------------------------------------------------------------------------
-- 2. enforce_plan_limits: cupos del plan Agencia (ilimitado, como Jumpseller)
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

  -- Trial evaluado primero (mismo orden que effective_plan_for y lib/plans.ts).
  if v_trial is not null and v_trial > now() then
    v_plan := 'pro';
  elsif v_plan in ('pro', 'business', 'agencia')
     and v_ends is not null and v_ends <= now() then
    v_plan := 'free';
  end if;

  v_eff_plan := v_plan;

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

  if (new.loyalty_goal is not null or new.loyalty_prize is not null)
     and v_eff_plan = 'free'
     and (tg_op = 'INSERT' or old.loyalty_goal is null) then
    raise exception 'La tarjeta de premios requiere el plan Instagram o superior.'
      using errcode = 'check_violation';
  end if;

  if new.logo_url is not null and v_eff_plan = 'free'
     and (tg_op = 'INSERT' or old.logo_url is null) then
    raise exception 'El logo personalizado requiere el plan Instagram o superior.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_plan_limits() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. effective_plan_for: reconocer agencia (mismas reglas de vencimiento/prueba)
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

  -- Trial evaluado primero: es independiente del plan de pago.
  if v_trial is not null and v_trial > now() then
    v_plan := 'pro';
  elsif v_plan in ('pro', 'business', 'agencia')
     and v_ends is not null and v_ends <= now() then
    v_plan := 'free';
  end if;

  return v_plan;
end;
$$;

revoke execute on function public.effective_plan_for(uuid) from public, anon, authenticated;
grant  execute on function public.effective_plan_for(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. connect_accounts: proveedor 'publora' y policies por plan actualizadas
-- ---------------------------------------------------------------------------
alter table public.connect_accounts
  drop constraint if exists connect_accounts_provider_check;
alter table public.connect_accounts
  add constraint connect_accounts_provider_check
  check (provider in ('jumpseller', 'instagram', 'omnisend', 'publora'));

drop policy if exists connect_accounts_insert_plan on public.connect_accounts;
create policy connect_accounts_insert_plan on public.connect_accounts
  for insert with check (
    auth.uid() = owner_id
    and (
      provider = 'omnisend'
      or (provider = 'publora'
          and effective_plan_for(auth.uid()) in ('pro', 'business', 'agencia'))
      or (provider = 'instagram'
          and effective_plan_for(auth.uid()) in ('pro', 'business', 'agencia'))
      or (provider = 'jumpseller'
          and effective_plan_for(auth.uid()) in ('business', 'agencia'))
    )
  );

-- ---------------------------------------------------------------------------
-- 5. profiles: plan de Flow objetivo (para otorgar Instagram o Jumpseller)
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists flow_plan text
  check (flow_plan is null or flow_plan in ('pro', 'business', 'agencia'));

-- ---------------------------------------------------------------------------
-- 6. Publora: cuentas sociales y publicaciones por comercio (backend-only)
-- ---------------------------------------------------------------------------
create table if not exists public.publora_accounts (
  owner_id uuid not null references auth.users on delete cascade,
  channel_key text not null,
  platform text not null,
  username text,
  display_name text,
  status text not null default 'ok',
  synced_at timestamptz not null default now(),
  primary key (owner_id, channel_key)
);

create table if not exists public.publora_posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  coupon_id uuid not null references public.coupons on delete cascade,
  post_group_id text,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'published', 'failed')),
  scheduled_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists publora_posts_owner_month
  on public.publora_posts (owner_id, created_at);
create index if not exists publora_posts_scheduled
  on public.publora_posts (owner_id)
  where status = 'scheduled';

alter table public.publora_accounts enable row level security;
alter table public.publora_posts enable row level security;
revoke all on public.publora_accounts, public.publora_posts
  from public, anon, authenticated;
grant all on public.publora_accounts, public.publora_posts to service_role;

-- ---------------------------------------------------------------------------
-- 7. Topes de publicación controlados desde Ecocupon
--    (espejo del Starter de Publora; ajustables con una nueva migración)
-- ---------------------------------------------------------------------------
create or replace function public.enforce_publora_caps()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month_start timestamptz :=
    date_trunc('month', now() at time zone 'America/Santiago')
    at time zone 'America/Santiago';
  v_month_count integer;
  v_scheduled_count integer;
begin
  select count(*) into v_month_count
  from public.publora_posts
  where owner_id = new.owner_id
    and created_at >= v_month_start;

  if v_month_count >= 15 then
    raise exception 'Límite mensual de publicaciones alcanzado (15).'
      using errcode = 'check_violation';
  end if;

  if new.status = 'scheduled' then
    select count(*) into v_scheduled_count
    from public.publora_posts
    where owner_id = new.owner_id
      and status = 'scheduled';

    if v_scheduled_count >= 3 then
      raise exception 'Solo se pueden mantener 3 publicaciones programadas a la vez.'
        using errcode = 'check_violation';
    end if;

    if new.scheduled_at is null
       or new.scheduled_at > now() + interval '7 days'
       or new.scheduled_at <= now() then
      raise exception 'La programación debe quedar entre ahora y 7 días adelante.'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists publora_post_caps on public.publora_posts;
create trigger publora_post_caps
  before insert on public.publora_posts
  for each row
  execute function public.enforce_publora_caps();

revoke execute on function public.enforce_publora_caps() from public, anon, authenticated;

commit;
