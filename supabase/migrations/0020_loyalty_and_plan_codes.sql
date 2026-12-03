-- 0020_loyalty_and_plan_codes.sql
--
-- Dos cosas que faltaban para vender y retener:
--
--   1. Tarjeta de premios (fidelizar). Un cupón normal se canjea y se acaba.
--      Con `loyalty_goal` el mismo cupón pasa a ser una tarjeta: el cliente
--      acumula sellos y al llegar a la meta gana `loyalty_prize`. Reutiliza
--      el modelo de instancias + canjes de la 0013: cada canje es un sello.
--
--   2. Códigos de prueba de los planes de pago. Un código de un solo uso (o
--      de N usos) que extiende el plan Pro/Business por X días, para poder
--      regalarlo por correo o WhatsApp sin pasar por Flow.
--
-- Idempotente: IF NOT EXISTS / OR REPLACE en todo.

begin;

-- ---------------------------------------------------------------------------
-- 1. Tarjeta de premios
-- ---------------------------------------------------------------------------
alter table public.coupons
  add column if not exists loyalty_goal integer
    check (loyalty_goal is null or (loyalty_goal between 2 and 30)),
  add column if not exists loyalty_prize text;

comment on column public.coupons.loyalty_goal is
  'Si no es null, el cupón es una tarjeta de premios: el cliente acumula esa cantidad de sellos y gana el premio.';
comment on column public.coupons.loyalty_prize is
  'Premio que se entrega al completar la tarjeta (texto libre).';

-- Desde cuándo cuenta la tarjeta actual. Al entregar el premio se reinicia:
-- los sellos anteriores dejan de contar y el cliente parte una tarjeta nueva.
alter table public.coupon_instances
  add column if not exists loyalty_reset_at timestamptz;

comment on column public.coupon_instances.loyalty_reset_at is
  'Marca de reinicio de la tarjeta de premios; los canjes anteriores a esta fecha no cuentan para la tarjeta actual.';

-- ---------------------------------------------------------------------------
-- 2. Códigos de prueba de planes de pago
-- ---------------------------------------------------------------------------
create table if not exists public.plan_codes (
  code        text primary key,
  plan        text not null check (plan in ('pro', 'business')),
  days        integer not null check (days between 1 and 365),
  max_uses    integer not null default 1 check (max_uses > 0),
  used_count  integer not null default 0 check (used_count >= 0),
  expires_at  timestamptz,
  note        text,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists plan_codes_created_at_idx
  on public.plan_codes (created_at desc);

alter table public.plan_codes enable row level security;

-- Sin políticas: la tabla sólo la tocan la service role (generar códigos) y la
-- RPC SECURITY DEFINER de canje. Ni anon ni authenticated leen ni escriben.
revoke all on public.plan_codes from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. RPC de canje: valida el código y extiende el plan de quien lo canjea
-- ---------------------------------------------------------------------------
create or replace function public.redeem_plan_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code    record;
  v_base    timestamptz;
  v_new_end timestamptz;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'reason', 'not_authenticated');
  end if;

  select * into v_code
  from public.plan_codes
  where code = upper(trim(p_code))
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_code.expires_at is not null and now() > v_code.expires_at then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;

  if v_code.used_count >= v_code.max_uses then
    return jsonb_build_object('ok', false, 'reason', 'exhausted');
  end if;

  -- Extiende desde lo que ya tenga, no desde hoy: canjear dos códigos suma.
  select greatest(coalesce(plan_ends_at, now()), now())
    into v_base
  from public.profiles
  where id = auth.uid();

  v_base := coalesce(v_base, now());
  v_new_end := v_base + make_interval(days => v_code.days);

  update public.profiles
     set plan_type   = v_code.plan,
         plan_ends_at = v_new_end,
         updated_at   = now()
   where id = auth.uid();

  update public.plan_codes
     set used_count = used_count + 1,
         updated_at = now()
   where code = v_code.code;

  return jsonb_build_object(
    'ok', true,
    'plan', v_code.plan,
    'plan_ends_at', v_new_end
  );
end;
$$;

revoke execute on function public.redeem_plan_code(text) from public, anon;
grant execute on function public.redeem_plan_code(text) to authenticated;

commit;
