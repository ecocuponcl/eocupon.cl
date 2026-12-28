-- RC1 consolidación — resolver 7 hallazgos GitHub/Vercel/Supabase
--
-- ═══════════════════════════════════════════════════════════════════
-- HALLAZGO 1: Ambigüedad de firmas mcp_oauth_read_v1
-- ═══════════════════════════════════════════════════════════════════
-- La migración 20261227103000 creó la firma (text, integer, uuid).
-- La migración 20261227220000 creó (text, integer, uuid, text).
-- PostgreSQL las trata como dos funciones distintas (overload).
-- Esto genera ambigüedad cuando el cliente llama solo con
-- {operation: "get_account"} — el resolutor de overload puede
-- elegir cualquiera de las dos.
--
-- Solución: eliminar la firma de 3 parámetros. La de 4 parámetros
-- tiene defaults compatibles: todas las llamadas existentes
-- (sin requested_code) siguen funcionando sin cambios.
drop function if exists public.mcp_oauth_read_v1(text, integer, uuid);

-- Re-confirmar grants de la firma canónica (idempotente).
revoke all   on function public.mcp_oauth_read_v1(text, integer, uuid, text) from public, anon;
grant execute on function public.mcp_oauth_read_v1(text, integer, uuid, text) to authenticated;


-- ═══════════════════════════════════════════════════════════════════
-- HALLAZGO 3: Gate de plan en mcp_oauth_catalog_v1
-- ═══════════════════════════════════════════════════════════════════
-- La RPC no verificaba el plan del usuario, solo el consent OAuth.
-- Un usuario Emprendedor (pro) podía llamar directamente a la RPC
-- y eludir el gate del handler MCP.
--
-- Se añade verificación de effective_plan_for():
--   - 'business' o 'agencia' → permitido
--   - cualquier otro → insufficient_privilege

drop function if exists public.mcp_oauth_catalog_v1(text, text, integer, integer);

create function public.mcp_oauth_catalog_v1(
  p_provider text    default 'jumpseller',
  p_search   text    default null,
  p_offset   integer default 0,
  p_size     integer default 20
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_owner             uuid    := auth.uid();
  v_client            text    := auth.jwt()->>'client_id';
  v_session           text    := auth.jwt()->>'session_id';
  v_account           uuid;
  v_payload           jsonb;
  v_total_count       integer;
  v_with_image_count  integer;
  v_plan              text;
begin
  -- ── Autenticación y consent OAuth ───────────────────────────────
  if v_owner is null or v_client is null then
    raise insufficient_privilege
      using message = 'Se requiere una sesión OAuth activa para consultar el catálogo.';
  end if;

  if not exists (
    select 1
      from auth.sessions s
      join auth.oauth_consents o on o.user_id = s.user_id and o.client_id = s.oauth_client_id
      join auth.oauth_clients  c on c.id = o.client_id
     where s.user_id               = v_owner
       and s.oauth_client_id       = v_client::uuid
       and s.id::text              = v_session
       and (s.not_after is null or s.not_after > now())
       and o.revoked_at   is null
       and c.deleted_at   is null
  ) then
    raise insufficient_privilege
      using message = 'Consent OAuth requerido para acceder al catálogo.';
  end if;

  -- ── Gate de plan (hallazgo 3): bloquear antes de leer datos ─────
  -- Verificamos el plan efectivo en la BD, no el claim del JWT,
  -- para que no sea eludible sin pasar por el handler de Next.js.
  v_plan := public.effective_plan_for(v_owner);
  if v_plan not in ('business', 'agencia') then
    raise insufficient_privilege
      using message =
        'El catálogo de Jumpseller requiere el plan Ecommerce de EcoCupon ($29.900/mes). '
        'Tu plan actual es ' || coalesce(v_plan, 'free') || '. '
        'Actualiza en /dashboard/cuenta.';
  end if;

  -- ── Validación de parámetros ─────────────────────────────────────
  if p_provider not in ('jumpseller') then
    raise invalid_parameter_value
      using message = 'provider debe ser jumpseller.';
  end if;
  if p_offset < 0 or p_offset > 2147483647 then
    raise invalid_parameter_value
      using message = 'page_offset inválido.';
  end if;
  if p_size < 1 or p_size > 50 then
    raise invalid_parameter_value
      using message = 'page_size debe estar entre 1 y 50.';
  end if;

  -- ── Buscar cuenta conectada ──────────────────────────────────────
  select ca.id into v_account
    from public.connect_accounts ca
   where ca.owner_id = v_owner
     and ca.provider = p_provider
   limit 1;

  if v_account is null then
    return jsonb_build_object(
      'connected',    false,
      'products',     '[]'::jsonb,
      'total_count',  0,
      'message',      'No hay cuenta de ' || p_provider
                      || ' conectada. Ve a /integraciones para autorizar.'
    );
  end if;

  -- ── Conteos globales (sin LIMIT/OFFSET) ─────────────────────────
  -- HALLAZGO 4: total_count y with_image_count son globales (todo el
  -- catálogo filtrado), no de la página actual. photos_available y
  -- photos_missing de la página se calculan en el handler TypeScript.
  select
    count(*),
    count(*) filter (where cp.image_url is not null and cp.image_url <> '')
  into v_total_count, v_with_image_count
    from public.connect_products cp
   where cp.account_id = v_account
     and (p_search is null
          or cp.title ilike '%' || p_search || '%'
          or cp.sku   ilike '%' || p_search || '%');

  -- ── Productos de la página ───────────────────────────────────────
  select jsonb_build_object(
    'connected',              true,
    'provider',               p_provider,
    'products',               coalesce(jsonb_agg(jsonb_build_object(
                                'id',             q.id,
                                'title',          q.title,
                                'sku',            q.sku,
                                'price',          q.price,
                                'discount_price', q.discount_price,
                                'stock',          q.stock,
                                'image_url',      q.image_url,
                                'permalink',      q.permalink
                              ) order by q.title), '[]'::jsonb),
    'offset',                 p_offset,
    'page_size',              p_size,
    -- Conteos GLOBALES del catálogo filtrado (hallazgo 4 aclarado)
    'total_count',            v_total_count,
    'global_with_image',      v_with_image_count,
    'global_without_image',   v_total_count - v_with_image_count
    -- photos_available y photos_missing son conteos de PÁGINA,
    -- calculados en el handler TypeScript sobre los productos devueltos.
  ) into v_payload
  from (
    select cp.id, cp.title, cp.sku, cp.price, cp.discount_price,
           cp.stock, cp.image_url, cp.permalink
      from public.connect_products cp
     where cp.account_id = v_account
       and (p_search is null
            or cp.title ilike '%' || p_search || '%'
            or cp.sku   ilike '%' || p_search || '%')
     order by cp.title
     limit p_size offset p_offset
  ) q;

  return coalesce(v_payload, jsonb_build_object(
    'connected',            true,
    'products',             '[]'::jsonb,
    'total_count',          v_total_count,
    'global_with_image',    v_with_image_count,
    'global_without_image', v_total_count - v_with_image_count
  ));
end;
$$;

revoke all   on function public.mcp_oauth_catalog_v1(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.mcp_oauth_catalog_v1(text, text, integer, integer) to authenticated;
