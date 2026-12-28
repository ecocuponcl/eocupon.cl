-- Añade total_count al resultado de mcp_oauth_catalog_v1.
--
-- Hallazgo de producción 2026-12-27: el catálogo de 4Time tiene 1.403 registros
-- (753 con imagen, 650 sin). Sin total_count el agente no puede informar al comercio
-- cuántos productos tiene ni si hay más páginas disponibles.
--
-- La función también devuelve with_image_count y without_image_count para facilitar
-- la auditoría de discrepancias de fotografía sin necesidad de paginar todo el catálogo.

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
  v_owner             uuid := auth.uid();
  v_client            text := auth.jwt()->>'client_id';
  v_session           text := auth.jwt()->>'session_id';
  v_account           uuid;
  v_payload           jsonb;
  v_total_count       integer;
  v_with_image_count  integer;
begin
  if v_owner is null or v_client is null then
    raise insufficient_privilege using message = 'Se requiere una sesión OAuth activa para consultar el catálogo.';
  end if;

  if not exists (
    select 1
      from auth.sessions s
      join auth.oauth_consents o on o.user_id = s.user_id and o.client_id = s.oauth_client_id
      join auth.oauth_clients  c on c.id = o.client_id
     where s.user_id = v_owner
       and s.oauth_client_id = v_client::uuid
       and s.id::text = v_session
       and (s.not_after is null or s.not_after > now())
       and o.revoked_at is null
       and c.deleted_at is null
  ) then
    raise insufficient_privilege using message = 'Consent OAuth requerido para acceder al catálogo.';
  end if;

  if p_provider not in ('jumpseller') then
    raise invalid_parameter_value using message = 'provider debe ser jumpseller.';
  end if;
  if p_offset < 0 or p_offset > 2147483647 then
    raise invalid_parameter_value using message = 'page_offset inválido.';
  end if;
  if p_size < 1 or p_size > 50 then
    raise invalid_parameter_value using message = 'page_size debe estar entre 1 y 50.';
  end if;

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
      'message', 'No hay cuenta de ' || p_provider || ' conectada. Ve a /integraciones para autorizar.'
    );
  end if;

  -- Conteos agregados (sin LIMIT/OFFSET) para informar paginación y auditoría.
  select
    count(*),
    count(*) filter (where cp.image_url is not null and cp.image_url <> '')
  into v_total_count, v_with_image_count
    from public.connect_products cp
   where cp.account_id = v_account
     and (p_search is null or cp.title ilike '%'||p_search||'%' or cp.sku ilike '%'||p_search||'%');

  select jsonb_build_object(
    'connected',           true,
    'provider',            p_provider,
    'products',            coalesce(jsonb_agg(jsonb_build_object(
                             'id',             q.id,
                             'title',          q.title,
                             'sku',            q.sku,
                             'price',          q.price,
                             'discount_price', q.discount_price,
                             'stock',          q.stock,
                             'image_url',      q.image_url,
                             'permalink',      q.permalink
                           ) order by q.title), '[]'::jsonb),
    'offset',              p_offset,
    'page_size',           p_size,
    'total_count',         v_total_count,
    'with_image_count',    v_with_image_count,
    'without_image_count', v_total_count - v_with_image_count
  ) into v_payload
  from (
    select cp.id, cp.title, cp.sku, cp.price, cp.discount_price,
           cp.stock, cp.image_url, cp.permalink
      from public.connect_products cp
     where cp.account_id = v_account
       and (p_search is null or cp.title ilike '%'||p_search||'%' or cp.sku ilike '%'||p_search||'%')
     order by cp.title
     limit p_size offset p_offset
  ) q;

  return coalesce(v_payload, jsonb_build_object(
    'connected',           true,
    'products',            '[]'::jsonb,
    'total_count',         v_total_count,
    'with_image_count',    v_with_image_count,
    'without_image_count', v_total_count - v_with_image_count
  ));
end;
$$;

revoke all   on function public.mcp_oauth_catalog_v1(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.mcp_oauth_catalog_v1(text, text, integer, integer) to authenticated;
