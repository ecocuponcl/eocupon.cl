-- 20270101130000_reconcile_production_schema.sql
--
-- Reconcilia las columnas que existen en producción (ecobase/vwjdfyljacoxwabtfoco)
-- pero no en las migraciones del repositorio. Detectadas por comparación del
-- dump de producción del 2026-12-30 con el esquema local.
--
-- Columnas detectadas en producción ausentes en staging:
--   redemptions.request_id       uuid  — clave idempotente de redeem_coupon()
--   coupons.campaign_redemption_limit integer — límite total entre instancias
--   coupon_instances.claim_hash  text  — hash 64-hex usado por claim_coupon()
--
-- Idempotente: IF NOT EXISTS en todo.

begin;

-- ---------------------------------------------------------------------------
-- 1. redemptions.request_id
--    Clave idempotente para redeem_coupon(). Si se envía el mismo request_id
--    dos veces, la RPC devuelve la fila existente con {replayed:true} sin
--    insertar duplicados.
-- ---------------------------------------------------------------------------
alter table public.redemptions
  add column if not exists request_id uuid;

comment on column public.redemptions.request_id is
  'UUID generado por el cliente antes de confirmar el canje. Si se reenvía el
   mismo request_id, redeem_coupon() devuelve la fila existente sin duplicar.';

create unique index if not exists redemptions_request_id_idx
  on public.redemptions (request_id)
  where request_id is not null;

-- ---------------------------------------------------------------------------
-- 2. coupons.campaign_redemption_limit
--    Límite total de canjes sumando todas las instancias del cupón.
--    Distinto de max_total_redemptions (que aplica por instancia).
-- ---------------------------------------------------------------------------
alter table public.coupons
  add column if not exists campaign_redemption_limit integer
  check (campaign_redemption_limit > 0);

comment on column public.coupons.campaign_redemption_limit is
  'Máximo acumulado entre todas las instancias del cupón. Cuando se alcanza,
   redeem_coupon() devuelve {code:"campaign_full"}.';

-- ---------------------------------------------------------------------------
-- 3. coupon_instances.claim_hash
--    Hash hex de 64 caracteres generado por el cliente al activar el cupón.
--    claim_coupon() lo usa para detectar instancias existentes idempotentemente.
-- ---------------------------------------------------------------------------
alter table public.coupon_instances
  add column if not exists claim_hash text
  check (claim_hash is null or claim_hash ~ '^[0-9a-f]{64}$');

comment on column public.coupon_instances.claim_hash is
  'Hash hex-64 generado por el cliente antes de POST /api/coupon-instance.
   claim_coupon() lo usa para devolver la instancia existente en lugar de crear
   un duplicado cuando el mismo cliente reactiva el mismo cupón.';

create unique index if not exists coupon_instances_coupon_claim_hash_idx
  on public.coupon_instances (coupon_id, claim_hash)
  where claim_hash is not null;

commit;
