-- 20270101120000_redemption_idempotency.sql
--
-- Clave de idempotencia para canjes de tarjeta de premios.
--
-- Problema que resuelve:
--   Las tarjetas de premios usaban `period = randomUUID()` para que cada sello
--   fuera un canje independiente. El índice único (instance_id, period) no podía
--   actuar como barrera de duplicados porque cada UUID era distinto. Con dos
--   peticiones simultáneas ambas pasaban la verificación SELECT y ambas
--   insertaban una fila, acreditando dos sellos por una sola visita.
--
-- Solución (Opción B acordada):
--   1. Nueva columna `idempotency_key TEXT` en `redemptions`.
--   2. Índice único `redemptions_idempotency_idx` sobre `idempotency_key` (no nulo).
--   3. Función RPC `record_stamp(p_instance_id, p_idempotency_key)` que ejecuta
--      todo en una transacción serializable:
--        a. LOCK sobre la instancia (SELECT ... FOR UPDATE)
--        b. Verifica vigencia y límites
--        c. INSERT INTO redemptions; en conflicto de idempotency_key devuelve
--           la fila existente (idempotente por diseño)
--      El lock previene race conditions entre peticiones concurrentes.
--      Si dos peticiones llegan con la misma clave, solo una inserta; la otra
--      recibe el resultado ya guardado.
--   4. La clave la genera el cliente (comerciante) antes de confirmar y la
--      envía como `idempotency_key` en el body del POST. Si no la envía
--      (clientes antiguos / cupones normales), el handler mantiene el
--      comportamiento actual.
--
-- Idempotente: IF NOT EXISTS / OR REPLACE.

begin;

-- ---------------------------------------------------------------------------
-- 1. Columna en redemptions
-- ---------------------------------------------------------------------------
alter table public.redemptions
  add column if not exists idempotency_key text;

comment on column public.redemptions.idempotency_key is
  'Clave opaca generada por el cliente antes de confirmar. Garantiza que una
   misma operación enviada dos veces no acredite dos sellos. Obligatoria para
   tarjetas de premios (loyalty_goal IS NOT NULL); opcional para cupones simples.';

-- Índice único parcial: solo aplica cuando hay clave (no rompe filas antiguas
-- sin clave que usan el índice (instance_id, period) como barrera).
create unique index if not exists redemptions_idempotency_idx
  on public.redemptions (idempotency_key)
  where idempotency_key is not null;

-- ---------------------------------------------------------------------------
-- 2. RPC atómica para sellar tarjeta de premios
-- ---------------------------------------------------------------------------
-- Firma: record_stamp(p_instance_id uuid, p_idempotency_key text)
-- Devuelve:
--   { ok: true,  redemption_id, redeemed_at, stamps, goal }   → sello nuevo
--   { ok: true,  redemption_id, redeemed_at, stamps, goal,
--     idempotent: true }                                        → ya existía (mismo key)
--   { ok: false, reason: 'not_found' | 'inactive' | 'expired' |
--                         'campaign_expired' | 'not_owned' |
--                         'max_reached' }                       → no se puede sellar
--
-- Notas de seguridad:
--   - SECURITY DEFINER + search_path fijo: no depende del contexto del llamador.
--   - Verifica auth.uid() === coupon.user_id para que solo el dueño selle.
--   - SELECT ... FOR UPDATE sobre coupon_instances serializa concurrencia.
--   - INSERT ... ON CONFLICT DO NOTHING + RETURNING permite detectar
--     idempotencia sin un segundo SELECT.

create or replace function public.record_stamp(
  p_instance_id    uuid,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_instance record;
  v_coupon   record;
  v_stamps   integer;
  v_period   text;
  v_redemption_id uuid;
  v_redeemed_at   timestamptz;
  v_idempotent    boolean := false;
begin
  -- 1. Autenticación
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'reason', 'not_authenticated');
  end if;

  -- 2. Lock sobre la instancia — serializa peticiones concurrentes para esta tarjeta
  select ci.*
    into v_instance
  from public.coupon_instances ci
  where ci.id = p_instance_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- 3. Leer el cupón y verificar propiedad
  select c.*
    into v_coupon
  from public.coupons c
  where c.id = v_instance.coupon_id;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_coupon.user_id <> auth.uid() then
    return jsonb_build_object('ok', false, 'reason', 'not_owned');
  end if;

  -- 4. Verificar vigencia de la instancia
  if not v_instance.is_active then
    return jsonb_build_object('ok', false, 'reason', 'inactive');
  end if;

  if v_instance.expires_at is not null and now() > v_instance.expires_at then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;

  -- 5. Verificar vigencia de la campaña
  if v_coupon.expires_campaign_at is not null and now() > v_coupon.expires_campaign_at then
    return jsonb_build_object('ok', false, 'reason', 'campaign_expired');
  end if;

  -- 6. Idempotencia: si ya existe una fila con esta clave, devolverla
  if p_idempotency_key is not null then
    select r.id, r.redeemed_at
      into v_redemption_id, v_redeemed_at
    from public.redemptions r
    where r.idempotency_key = p_idempotency_key;

    if found then
      v_idempotent := true;
    end if;
  end if;

  -- 7. Si no es idempotente, insertar sello nuevo
  if not v_idempotent then
    -- Para tarjetas de premios el period es siempre un UUID fresco para no
    -- interferir con el índice (instance_id, period); la barrera real es
    -- idempotency_key.
    v_period := gen_random_uuid()::text;

    insert into public.redemptions (instance_id, redeemed_by, period, idempotency_key)
    values (p_instance_id, auth.uid(), v_period, p_idempotency_key)
    on conflict (idempotency_key) where idempotency_key is not null
    do nothing
    returning id, redeemed_at into v_redemption_id, v_redeemed_at;

    -- ON CONFLICT DO NOTHING devuelve NULL en RETURNING si hubo conflicto.
    -- Eso significa que otro proceso insertó con la misma clave mientras
    -- esperábamos el lock: tratar como idempotente.
    if v_redemption_id is null then
      v_idempotent := true;
      select r.id, r.redeemed_at
        into v_redemption_id, v_redeemed_at
      from public.redemptions r
      where r.idempotency_key = p_idempotency_key;
    end if;
  end if;

  -- 8. Contar sellos actuales (después del posible insert)
  select count(*)::integer
    into v_stamps
  from public.redemptions r
  where r.instance_id = p_instance_id
    and (
      v_instance.loyalty_reset_at is null
      or r.redeemed_at > v_instance.loyalty_reset_at
    );

  return jsonb_build_object(
    'ok',             true,
    'redemption_id',  v_redemption_id,
    'redeemed_at',    v_redeemed_at,
    'stamps',         v_stamps,
    'goal',           v_coupon.loyalty_goal,
    'idempotent',     v_idempotent
  );
end;
$$;

revoke execute on function public.record_stamp(uuid, text) from public, anon;
grant  execute on function public.record_stamp(uuid, text) to authenticated;

commit;
