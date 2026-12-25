-- =============================================================================
-- 20261225150200_mcp_oauth_rpc_v2_disambiguation.sql
--
-- v2 de mcp_oauth_write_v1 y mcp_oauth_catalog_v1.
--
-- Corrige 42702 (column reference is ambiguous): renombra variables y
-- parámetros con prefijos v_/p_ para que nunca colisionen con nombres de
-- columnas (client_id, provider, session_id, etc.).
-- Mantiene intactos los controles: consent OAuth activo + triggers de plan.
-- =============================================================================

-- ── Escritura ───────────────────────────────────────────────────────────────
drop function if exists public.mcp_oauth_write_v1(text, jsonb);

create function public.mcp_oauth_write_v1(
  p_operation text,
  p_params    jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
volatile security definer set search_path = ''
as $$
declare
  v_owner  uuid := auth.uid();
  v_client text := auth.jwt()->>'client_id';
  v_session text := auth.jwt()->>'session_id';
  v_payload jsonb;
  v_title text; v_biz text; v_disc integer; v_code text;
  v_desc text; v_cond text; v_public boolean; v_period text;
  v_expires timestamptz; v_logo text; v_goal integer; v_prize text;
  v_coupon uuid;
begin
  if v_owner is null or v_client is null then
    raise insufficient_privilege using message = 'Se requiere una sesión OAuth activa para operaciones de escritura.';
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
    raise insufficient_privilege using message = 'Consent OAuth no encontrado o revocado. El usuario debe volver a autorizar el agente.';
  end if;

  case p_operation
    when 'create_coupon' then
      v_title   := nullif(trim(p_params->>'title'), '');
      v_biz     := nullif(trim(p_params->>'business_name'), '');
      v_disc    := (p_params->>'discount_percentage')::integer;
      v_code    := nullif(trim(upper(p_params->>'coupon_code')), '');
      v_desc    := nullif(trim(p_params->>'description'), '');
      v_cond    := nullif(trim(p_params->>'conditions'), '');
      v_public  := coalesce((p_params->>'is_public')::boolean, false);
      v_period  := nullif(trim(p_params->>'redemption_period'), '');
      v_logo    := nullif(trim(p_params->>'logo_url'), '');
      v_goal    := (p_params->>'loyalty_goal')::integer;
      v_prize   := nullif(trim(p_params->>'loyalty_prize'), '');
      begin
        v_expires := nullif(trim(p_params->>'expires_campaign_at'), '')::timestamptz;
      exception when others then
        raise invalid_parameter_value using message = 'expires_campaign_at no es una fecha ISO 8601 válida.';
      end;

      if v_title is null or length(v_title) > 100 then
        raise invalid_parameter_value using message = 'title es obligatorio y tiene máximo 100 caracteres.';
      end if;
      if v_biz is null or length(v_biz) > 100 then
        raise invalid_parameter_value using message = 'business_name es obligatorio y tiene máximo 100 caracteres.';
      end if;
      if v_disc is null or v_disc < 1 or v_disc > 100 then
        raise invalid_parameter_value using message = 'discount_percentage debe ser un entero entre 1 y 100.';
      end if;
      if v_code is null or v_code !~ '^[A-Z0-9_-]{3,32}$' then
        raise invalid_parameter_value using message = 'coupon_code solo admite mayúsculas, números, guión y guión bajo (3–32 chars).';
      end if;
      if v_period is not null and v_period not in ('once','daily','weekly','monthly','unlimited') then
        raise invalid_parameter_value using message = 'redemption_period debe ser once, daily, weekly, monthly o unlimited.';
      end if;

      insert into public.coupons (
        user_id, title, business_name, discount_percentage, coupon_code,
        description, conditions, is_public, redemption_period,
        expires_campaign_at, logo_url, loyalty_goal, loyalty_prize
      ) values (
        v_owner, v_title, v_biz, v_disc, v_code,
        v_desc, v_cond, v_public,
        coalesce(v_period, 'once'),
        v_expires, v_logo, v_goal, v_prize
      )
      returning id into v_coupon;

      select jsonb_build_object(
        'id',                  cp.id,
        'title',               cp.title,
        'business_name',       cp.business_name,
        'coupon_code',         cp.coupon_code,
        'discount_percentage', cp.discount_percentage,
        'is_public',           cp.is_public,
        'redemption_period',   cp.redemption_period,
        'expires_campaign_at', cp.expires_campaign_at,
        'created_at',          cp.created_at
      ) into v_payload
      from public.coupons cp
      where cp.id = v_coupon;

    else
      raise invalid_parameter_value using message = 'Operación no reconocida: ' || p_operation;
  end case;

  return v_payload;
end;
$$;

revoke all   on function public.mcp_oauth_write_v1(text, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_oauth_write_v1(text, jsonb) to authenticated;

-- ── Catálogo ────────────────────────────────────────────────────────────────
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
  v_owner   uuid := auth.uid();
  v_client  text := auth.jwt()->>'client_id';
  v_session text := auth.jwt()->>'session_id';
  v_account uuid;
  v_payload jsonb;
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
      'connected', false,
      'products', '[]'::jsonb,
      'message', 'No hay cuenta de ' || p_provider || ' conectada. Ve a /integraciones para autorizar.'
    );
  end if;

  select jsonb_build_object(
    'connected', true,
    'provider',  p_provider,
    'products',  coalesce(jsonb_agg(jsonb_build_object(
                   'id', q.id, 'title', q.title, 'sku', q.sku,
                   'price', q.price, 'discount_price', q.discount_price,
                   'stock', q.stock, 'image_url', q.image_url,
                   'permalink', q.permalink
                 ) order by q.title), '[]'::jsonb),
    'offset', p_offset,
    'page_size', p_size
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

  return coalesce(v_payload, jsonb_build_object('connected',true,'products','[]'::jsonb));
end;
$$;

revoke all   on function public.mcp_oauth_catalog_v1(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.mcp_oauth_catalog_v1(text, text, integer, integer) to authenticated;
