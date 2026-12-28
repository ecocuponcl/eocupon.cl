-- =============================================================================
-- 20261228160000_store_discount_state.sql
-- Trazabilidad honesta del descuento en la tienda (Jumpseller):
--   pending_config      → cupón creado en Ecocupon, código aún sin configurar
--                          manualmente en la promoción de la tienda.
--   confirmed_in_store  → el comercio confirmó que creó la promoción/cupón en
--                          Jumpseller con el mismo código.
--   order_associated    → un webhook de pedidos registró un pedido que usó el
--                          código (registro idempotente por order_id).
-- El canje validado por Ecocupon sigue midiéndose en redemptions: nunca se
-- presenta un clic ni un pedido como canje confirmado.
-- =============================================================================

alter table public.coupons
  add column if not exists store_discount_state text not null default 'pending_config';

do $$
begin
  alter table public.coupons drop constraint if exists coupons_store_discount_state_check;
  alter table public.coupons
    add constraint coupons_store_discount_state_check
    check (store_discount_state in ('pending_config','confirmed_in_store','order_associated'));
end $$;

-- Registro idempotente de pedidos asociados a un código de Ecocupon.
create table if not exists public.coupon_store_orders (
  order_id   text primary key,
  coupon_id  uuid not null references public.coupons(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Escrituras solo desde el servidor (service role); sin acceso anónimo ni de
-- sesión de dashboard directa.
alter table public.coupon_store_orders enable row level security;
revoke all on public.coupon_store_orders from anon, authenticated;
