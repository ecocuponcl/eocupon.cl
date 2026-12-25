-- =============================================================================
-- 20261225150001_mcp_oauth_catalog_v1.sql
--
-- RPC de lectura de catálogo Jumpseller para clientes MCP OAuth.
--
-- Permite a Kiro, Codex y otros agentes autorizados consultar el catálogo
-- de productos de Jumpseller del comercio, con los mismos controles de
-- consent que las demás RPCs MCP. Los datos vienen de connect_products
-- (ya sincronizados por el job de connect). No hace llamadas externas.
--
-- Columnas devueltas: id, title, sku, price, discount_price, stock,
--   image_url, permalink — suficiente para que un agente elija un producto
--   y cree un cupón asociado.
-- =============================================================================

create or replace function public.mcp_oauth_catalog_v1(
  provider    text    default 'jumpseller',
  search_term text    default null,
  page_offset integer default 0,
  page_size   integer default 20
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner_uid  uuid := auth.uid();
  client_id  text := auth.jwt()->>'client_id';
  session_id text := auth.jwt()->>'session_id';
  payload    jsonb;
  v_account_id uuid;
begin
  -- ── 1. Validar sesión OAuth con consent activo ──────────────────────────
  if owner_uid is null or client_id is null then
    raise insufficient_privilege
      using message = 'Se requiere una sesión OAuth activa para consultar el catálogo.';
  end if;

  if not exists (
    select 1
    from auth.sessions   s
    join auth.oauth_consents o on o.user_id      = s.user_id
                              and o.client_id    = s.oauth_client_id
    join auth.oauth_clients  c on c.id           = o.client_id
    where s.user_id         = owner_uid
      and s.oauth_client_id = client_id::uuid
      and s.id::text        = session_id
      and (s.not_after is null or s.not_after > now())
      and o.revoked_at is null
      and c.deleted_at is null
  ) then
    raise insufficient_privilege
      using message = 'Consent OAuth requerido para acceder al catálogo.';
  end if;

  -- ── 2. Validar parámetros ───────────────────────────────────────────────
  if provider not in ('jumpseller') then
    raise invalid_parameter_value
      using message = 'provider debe ser jumpseller.';
  end if;
  if page_offset < 0 or page_offset > 2147483647 then
    raise invalid_parameter_value using message = 'page_offset inválido.';
  end if;
  if page_size < 1 or page_size > 50 then
    raise invalid_parameter_value using message = 'page_size debe estar entre 1 y 50.';
  end if;

  -- ── 3. Obtener cuenta del proveedor del comercio ────────────────────────
  select id into v_account_id
  from public.connect_accounts
  where owner_id = owner_uid
    and provider  = mcp_oauth_catalog_v1.provider
  limit 1;

  if v_account_id is null then
    return jsonb_build_object(
      'products', '[]'::jsonb,
      'total', 0,
      'connected', false,
      'message', 'No hay cuenta de ' || provider || ' conectada. Ve a /integraciones para autorizar.'
    );
  end if;

  -- ── 4. Consultar productos ──────────────────────────────────────────────
  select jsonb_build_object(
    'connected', true,
    'provider',  mcp_oauth_catalog_v1.provider,
    'products',  coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id',             p.id,
          'title',          p.title,
          'sku',            p.sku,
          'price',          p.price,
          'discount_price', p.discount_price,
          'stock',          p.stock,
          'image_url',      p.image_url,
          'permalink',      p.permalink
        )
        order by p.title
      ),
      '[]'::jsonb
    ),
    'offset', page_offset,
    'page_size', page_size
  ) into payload
  from (
    select id, title, sku, price, discount_price, stock, image_url, permalink
    from public.connect_products
    where account_id = v_account_id
      and (
        search_term is null
        or title ilike '%' || search_term || '%'
        or sku   ilike '%' || search_term || '%'
      )
    order by title
    limit page_size
    offset page_offset
  ) p;

  return coalesce(payload, jsonb_build_object('connected',true,'products','[]'::jsonb,'total',0));
end;
$$;

revoke all   on function public.mcp_oauth_catalog_v1(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.mcp_oauth_catalog_v1(text, text, integer, integer) to authenticated;

comment on function public.mcp_oauth_catalog_v1(text, text, integer, integer) is
  'Consulta el catálogo de productos sincronizados desde Jumpseller '
  'para el comercio autenticado. Solo accesible con consent OAuth activo.';
