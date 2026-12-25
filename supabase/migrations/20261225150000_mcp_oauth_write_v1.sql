-- =============================================================================
-- 20261225150000_mcp_oauth_write_v1.sql
--
-- RPC segura para escrituras MCP desde cualquier cliente OAuth autorizado.
--
-- Contexto: la policy dashboard_session_only en public.coupons bloquea INSERT
-- y UPDATE cuando el JWT contiene un client_id OAuth. Esto es correcto como
-- defensa de la tabla directa. Las operaciones de escritura desde agentes MCP
-- pasan por esta RPC que:
--   1. Valida que el caller es un token OAuth con sesión activa y consent vigente.
--   2. Verifica límites de plan via la función enforce_plan_limits (trigger de BD).
--   3. Ejecuta la operación como security definer, saltando la policy de tabla.
--   4. No acepta valores calculados por el agente: user_id = auth.uid() siempre.
--
-- Clientes OAuth permitidos: cualquiera registrado en auth.oauth_clients con
-- consent activo del usuario — no solo ChatGPT. Kiro, Codex, etc. quedan
-- habilitados automáticamente.
--
-- Reversible: DROP FUNCTION mcp_oauth_write_v1(text, jsonb)
-- =============================================================================

create or replace function public.mcp_oauth_write_v1(
  operation  text,
  params     jsonb  default '{}'::jsonb
) returns jsonb
language plpgsql
volatile              -- escribe
security definer      -- salta dashboard_session_only
set search_path = ''  -- sin search_path implícito
as $$
declare
  owner_uid  uuid    := auth.uid();
  client_id  text    := auth.jwt()->>'client_id';
  session_id text    := auth.jwt()->>'session_id';
  payload    jsonb;

  -- campos de create_coupon
  v_title               text;
  v_business_name       text;
  v_discount            integer;
  v_code                text;
  v_description         text;
  v_conditions          text;
  v_is_public           boolean;
  v_redemption_period   text;
  v_expires_campaign_at timestamptz;
  v_logo_url            text;
  v_loyalty_goal        integer;
  v_loyalty_prize       text;
  v_coupon_id           uuid;
begin
  -- ── 1. Validar que hay una sesión OAuth activa con consent no revocado ──
  if owner_uid is null or client_id is null then
    raise insufficient_privilege
      using message = 'Se requiere una sesión OAuth activa para operaciones de escritura.';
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
      using message = 'Consent OAuth no encontrado o revocado. El usuario debe volver a autorizar el agente.';
  end if;

  -- ── 2. Despachar operación ──────────────────────────────────────────────
  case operation

    -- ── create_coupon ────────────────────────────────────────────────────
    when 'create_coupon' then

      -- Extraer y validar campos (sin dynamic SQL: todo es literal)
      v_title             := nullif(trim(params->>'title'), '');
      v_business_name     := nullif(trim(params->>'business_name'), '');
      v_discount          := (params->>'discount_percentage')::integer;
      v_code              := nullif(trim(upper(params->>'coupon_code')), '');
      v_description       := nullif(trim(params->>'description'), '');
      v_conditions        := nullif(trim(params->>'conditions'), '');
      v_is_public         := coalesce((params->>'is_public')::boolean, false);
      v_redemption_period := nullif(trim(params->>'redemption_period'), '');
      v_logo_url          := nullif(trim(params->>'logo_url'), '');
      v_loyalty_goal      := (params->>'loyalty_goal')::integer;
      v_loyalty_prize     := nullif(trim(params->>'loyalty_prize'), '');

      -- Parsear expires_campaign_at (NULL si no viene o viene vacío)
      begin
        v_expires_campaign_at := nullif(trim(params->>'expires_campaign_at'), '')::timestamptz;
      exception when others then
        raise invalid_parameter_value
          using message = 'expires_campaign_at no es una fecha ISO 8601 válida.';
      end;

      -- Validaciones básicas (segunda línea tras las del route)
      if v_title is null or length(v_title) > 100 then
        raise invalid_parameter_value
          using message = 'title es obligatorio y tiene máximo 100 caracteres.';
      end if;
      if v_business_name is null or length(v_business_name) > 100 then
        raise invalid_parameter_value
          using message = 'business_name es obligatorio y tiene máximo 100 caracteres.';
      end if;
      if v_discount is null or v_discount < 1 or v_discount > 100 then
        raise invalid_parameter_value
          using message = 'discount_percentage debe ser un entero entre 1 y 100.';
      end if;
      if v_code is null or v_code !~ '^[A-Z0-9_-]{3,32}$' then
        raise invalid_parameter_value
          using message = 'coupon_code solo admite mayúsculas, números, guión y guión bajo (3–32 chars).';
      end if;
      if v_redemption_period is not null and
         v_redemption_period not in ('once','daily','weekly','monthly','unlimited') then
        raise invalid_parameter_value
          using message = 'redemption_period debe ser once, daily, weekly, monthly o unlimited.';
      end if;

      -- INSERT — el trigger enforce_plan_limits verifica límite mensual, loyalty y logo
      insert into public.coupons (
        user_id, title, business_name, discount_percentage, coupon_code,
        description, conditions, is_public, redemption_period,
        expires_campaign_at, logo_url, loyalty_goal, loyalty_prize
      ) values (
        owner_uid, v_title, v_business_name, v_discount, v_code,
        v_description, v_conditions, v_is_public,
        coalesce(v_redemption_period, 'once'),
        v_expires_campaign_at, v_logo_url, v_loyalty_goal, v_loyalty_prize
      )
      returning id into v_coupon_id;

      select jsonb_build_object(
        'id',                  c.id,
        'title',               c.title,
        'business_name',       c.business_name,
        'coupon_code',         c.coupon_code,
        'discount_percentage', c.discount_percentage,
        'is_public',           c.is_public,
        'redemption_period',   c.redemption_period,
        'expires_campaign_at', c.expires_campaign_at,
        'created_at',          c.created_at
      ) into payload
      from public.coupons c
      where c.id = v_coupon_id;

    else
      raise invalid_parameter_value
        using message = 'Operación no reconocida: ' || operation;
  end case;

  return payload;
end;
$$;

-- Solo los usuarios autenticados pueden llamar esta función; anon nunca.
revoke all   on function public.mcp_oauth_write_v1(text, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_oauth_write_v1(text, jsonb) to authenticated;

comment on function public.mcp_oauth_write_v1(text, jsonb) is
  'Operaciones de escritura MCP desde tokens OAuth. Valida consent activo, '
  'delega gates de plan al trigger enforce_plan_limits. '
  'No acepta user_id del caller: usa auth.uid() siempre.';
