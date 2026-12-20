-- 20261220150500_connect_products_details.sql
--
-- Agrega detalles del catálogo sincronizado desde Jumpseller (descripción,
-- imagen principal, precio de descuento, enlace y marca de actualización)
-- para alimentar la creación y difusión de cupones desde el Dashboard.

begin;

alter table public.connect_products
  add column if not exists description text,
  add column if not exists image_url text,
  add column if not exists discount_price numeric,
  add column if not exists permalink text,
  add column if not exists updated_at timestamptz not null default now();

commit;
