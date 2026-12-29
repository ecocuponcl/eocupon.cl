-- Meta Privacy Callbacks — refuerzo de identidad y seguimiento de eliminación
-- Resuelve tres deficiencias detectadas en auditoría:
-- 1. connect_accounts no tiene columna para el Facebook User ID (distinto al IG Account ID).
-- 2. No existe tabla de seguimiento persistente para las solicitudes de data deletion de Meta.
-- 3. La eliminación de datos en /deletion sólo vaciaba secret, no borraba registros relacionados.

-- ── Columna facebook_user_id ─────────────────────────────────────────────────
-- Almacena el user_id de Facebook (payload.user_id en signed_request) por separado
-- del external_id (IG Professional Account ID). Permite que /deauthorize encuentre
-- la cuenta correcta incluso cuando los dos identificadores difieren.
alter table public.connect_accounts
  add column if not exists facebook_user_id text;

-- Índice para búsquedas rápidas por facebook_user_id.
create index if not exists connect_accounts_fb_uid
  on public.connect_accounts(facebook_user_id)
  where facebook_user_id is not null;

-- ── Tabla deletion_requests ──────────────────────────────────────────────────
-- Registra cada solicitud de eliminación recibida desde Meta (data deletion callback).
-- Permite que /eliminacion-de-datos?code=X muestre un estado real y verificable,
-- y que se pueda auditar la solicitud en el futuro.
create table if not exists public.deletion_requests (
  id               uuid primary key default gen_random_uuid(),
  confirmation_code text not null unique,       -- hash derivado del facebook_user_id
  facebook_user_id  text not null,              -- user_id recibido en signed_request
  requested_at      timestamptz not null default now(),
  completed_at      timestamptz,                -- null = pendiente; non-null = datos borrados
  note              text                        -- motivo o log de error si aplica
);

-- RLS: sin acceso directo; sólo service_role.
alter table public.deletion_requests enable row level security;
revoke all on public.deletion_requests from public, anon, authenticated;
grant all on public.deletion_requests to service_role;
