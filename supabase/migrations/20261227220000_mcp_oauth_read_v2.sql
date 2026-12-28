-- RC1 consolidación — mcp_oauth_read_v1 v2
--
-- Cambios respecto a la versión anterior (20261227103000):
--
--   list_coupons  — añade description, conditions, redemption_period, logo_url,
--                   loyalty_goal, loyalty_prize, views, shares_count,
--                   redemptions (subconsulta), linked_product (JOIN connect_offers +
--                   connect_products), visibility, dashboard_url
--
--   get_coupon    — nueva operación: recupera un cupón individual por UUID o código,
--                   incluyendo todos los campos de list_coupons + métricas completas
--
--   get_creative_assets — nueva operación: devuelve la imagen descargable,
--                   QR, enlace público, condiciones y texto comercial de un cupón
--
-- La firma de la función no cambia (mismos parámetros); se reemplaza con
-- create or replace para mantener los grants sin interrupción.
--
-- Visibilidad de promociones (hallazgo 2 de la iteración):
--   is_public = false + no tiene instancias → 'draft'    (solo el dueño)
--   is_public = false + tiene instancias    → 'unlisted' (accesible por enlace)
--   is_public = true                        → 'public'   (visible en cuponera)
-- Esta distinción se calcula aquí una vez y se devuelve como campo `visibility`.

create or replace function public.mcp_oauth_read_v1(
  operation        text,
  page_offset      integer   default 0,
  requested_coupon uuid      default null,
  requested_code   text      default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  owner_uid      uuid := auth.uid();
  client_id_text text := auth.jwt()->>'client_id';
  v_coupon_id    uuid;
  payload        jsonb;
  v_site         text := 'https://www.ecocupon.cl';
begin
  -- ── Verificación de consent OAuth ──────────────────────────────────────
  if owner_uid is null or client_id_text is null or not exists (
    select 1 from auth.sessions s
    join auth.oauth_consents o on o.user_id = s.user_id and o.client_id = s.oauth_client_id
    join auth.oauth_clients  c on c.id = o.client_id
    where s.user_id               = owner_uid
      and s.oauth_client_id::text = client_id_text
      and s.id::text              = auth.jwt()->>'session_id'
      and (s.not_after is null or s.not_after > now())
      and o.revoked_at   is null
      and c.deleted_at   is null
  ) then
    raise insufficient_privilege using message = 'Active OAuth consent required';
  end if;

  -- ── Operaciones ─────────────────────────────────────────────────────────
  case operation

    -- ── get_account ─────────────────────────────────────────────────────
    when 'get_account' then
      select to_jsonb(p) into payload from (
        select
          plan_type, trial_ends_at, plan_ends_at, email, business_name,
          public.effective_plan_for(owner_uid) as effective_plan,
          (select count(*) from public.coupons c
             where c.user_id = owner_uid
               and c.created_at >= date_trunc('month', now(), 'America/Santiago')
          ) as coupons_used_this_month,
          (date_trunc('month', now() at time zone 'America/Santiago') + interval '1 month')
            at time zone 'America/Santiago' as coupons_renews_at
        from public.profiles where id = owner_uid
      ) p;

    -- ── list_coupons (ampliado) ──────────────────────────────────────────
    when 'list_coupons' then
      if page_offset is null or page_offset < 0 then raise invalid_parameter_value; end if;
      select coalesce(jsonb_agg(row_to_json(c)::jsonb order by c.created_at desc, c.id), '[]'::jsonb)
      into payload
      from (
        select
          c.id,
          c.title,
          c.business_name,
          c.discount_percentage,
          c.coupon_code,
          c.description,
          c.conditions,
          c.is_public,
          case
            when c.is_public = true then 'public'
            when exists (
              select 1 from public.coupon_instances ci where ci.coupon_id = c.id limit 1
            ) then 'unlisted'
            else 'draft'
          end as visibility,
          c.redemption_period,
          c.expires_campaign_at,
          c.logo_url,
          c.loyalty_goal,
          c.loyalty_prize,
          c.views,
          c.shares_count,
          (select count(*) from public.redemptions r
             join public.coupon_instances ci on ci.id = r.instance_id
            where ci.coupon_id = c.id
          ) as redemptions,
          -- Producto Jumpseller vinculado (si existe)
          case when cp.id is not null then jsonb_build_object(
            'product_id',  cp.id,
            'title',       cp.title,
            'sku',         cp.sku,
            'price',       cp.price,
            'image_url',   cp.image_url,
            'permalink',   cp.permalink
          ) else null end as linked_product,
          -- URLs de acción directa
          v_site || '/dashboard/' || c.id as dashboard_url,
          case when c.is_public = true and (c.expires_campaign_at is null
            or c.expires_campaign_at > now())
            then v_site || '/cupon/' || c.id else null
          end as public_url,
          -- Imagen del cupón para compartir (si está generada)
          case when c.generated_image_url is not null and c.generated_image_url like '/api/%'
            then v_site || c.generated_image_url else c.generated_image_url
          end as coupon_image_url,
          c.created_at
        from public.coupons c
        left join public.connect_offers co on co.coupon_id = c.id
        left join public.connect_products cp on cp.id = co.product_id
        where c.user_id = owner_uid
        order by c.created_at desc, c.id
        limit 25 offset page_offset
      ) c;

    -- ── get_coupon — consulta individual por ID o código ────────────────
    when 'get_coupon' then
      -- Acepta UUID en requested_coupon o código en requested_code
      if requested_coupon is not null then
        v_coupon_id := requested_coupon;
      elsif requested_code is not null then
        select id into v_coupon_id from public.coupons
         where user_id = owner_uid
           and upper(coupon_code) = upper(requested_code)
         limit 1;
        if v_coupon_id is null then
          return jsonb_build_object('found', false, 'message',
            'No se encontró el código ' || requested_code || ' en este comercio.');
        end if;
      else
        raise invalid_parameter_value using message =
          'Se requiere requested_coupon (UUID) o requested_code (texto).';
      end if;

      select row_to_json(c)::jsonb into payload
      from (
        select
          c.id, c.title, c.business_name, c.discount_percentage, c.coupon_code,
          c.description, c.conditions, c.is_public,
          case
            when c.is_public = true then 'public'
            when exists (select 1 from public.coupon_instances ci where ci.coupon_id = c.id limit 1) then 'unlisted'
            else 'draft'
          end as visibility,
          c.redemption_period, c.expires_campaign_at,
          c.logo_url, c.loyalty_goal, c.loyalty_prize,
          c.views, c.shares_count,
          (select count(*) from public.redemptions r
             join public.coupon_instances ci on ci.id = r.instance_id
            where ci.coupon_id = c.id) as redemptions,
          case when cp.id is not null then jsonb_build_object(
            'product_id', cp.id, 'title', cp.title, 'sku', cp.sku,
            'price', cp.price, 'image_url', cp.image_url, 'permalink', cp.permalink
          ) else null end as linked_product,
          v_site || '/dashboard/' || c.id as dashboard_url,
          case when c.is_public = true and (c.expires_campaign_at is null
            or c.expires_campaign_at > now())
            then v_site || '/cupon/' || c.id else null end as public_url,
          case when c.generated_image_url is not null and c.generated_image_url like '/api/%'
            then v_site || c.generated_image_url else c.generated_image_url
          end as coupon_image_url,
          c.created_at
        from public.coupons c
        left join public.connect_offers co on co.coupon_id = c.id
        left join public.connect_products cp on cp.id = co.product_id
        where c.user_id = owner_uid and c.id = v_coupon_id
      ) c;

      if payload is null then
        return jsonb_build_object('found', false, 'message', 'Cupón no encontrado.');
      end if;
      payload := payload || jsonb_build_object('found', true);

    -- ── get_creative_assets ──────────────────────────────────────────────
    -- Devuelve los recursos publicitarios listos para distribuir.
    -- No genera imágenes: informa lo que ya existe.
    when 'get_creative_assets' then
      if requested_coupon is null then
        raise invalid_parameter_value using message = 'Se requiere requested_coupon (UUID).';
      end if;
      select jsonb_build_object(
        'coupon_id',      c.id,
        'title',          c.title,
        'business_name',  c.business_name,
        'coupon_code',    c.coupon_code,
        'discount_percentage', c.discount_percentage,
        'conditions',     c.conditions,
        'expires_campaign_at', c.expires_campaign_at,
        'visibility',     case when c.is_public then 'public' else 'draft' end,
        -- Imagen descargable (URL absoluta si existe)
        'coupon_image_url', case
          when c.generated_image_url is not null and c.generated_image_url like '/api/%'
            then v_site || c.generated_image_url
          else c.generated_image_url
        end,
        -- Enlace público para QR y distribución (null si no es público o está vencido)
        'public_url', case
          when c.is_public = true and (c.expires_campaign_at is null or c.expires_campaign_at > now())
            then v_site || '/cupon/' || c.id
          else null
        end,
        -- Texto comercial listo para copiar/pegar
        'share_text', case
          when c.is_public = true and (c.expires_campaign_at is null or c.expires_campaign_at > now())
            then c.discount_percentage::text || '% de descuento en ' || c.business_name ||
                 '. Código: ' || c.coupon_code ||
                 '. Canjea aquí: ' || v_site || '/cupon/' || c.id
          else null
        end,
        'dashboard_url',  v_site || '/dashboard/' || c.id,
        'ready_to_share', c.is_public = true and c.generated_image_url is not null
                          and (c.expires_campaign_at is null or c.expires_campaign_at > now()),
        'missing', case
          when c.generated_image_url is null and not c.is_public then
            jsonb_build_array('imagen del cupón', 'publicación del cupón')
          when c.generated_image_url is null then
            jsonb_build_array('imagen del cupón')
          when not c.is_public then
            jsonb_build_array('publicación del cupón')
          else '[]'::jsonb
        end
      ) into payload
      from public.coupons c
      where c.user_id = owner_uid and c.id = requested_coupon;

      if payload is null then
        return jsonb_build_object('found', false, 'message', 'Cupón no encontrado.');
      end if;

    -- ── get_coupon_metrics ───────────────────────────────────────────────
    when 'get_coupon_metrics' then
      select jsonb_build_object(
        'id',           c.id,
        'views',        c.views,
        'shares_count', c.shares_count,
        'redemptions',  (select count(*) from public.redemptions r
                           join public.coupon_instances i on i.id = r.instance_id
                          where i.coupon_id = c.id)
      ) into payload
      from public.coupons c
      where c.user_id = owner_uid and c.id = requested_coupon;

    else raise invalid_parameter_value;
  end case;

  return payload;
end;
$$;

-- Los grants ya existen de la versión anterior; create or replace los conserva.
-- Re-ejecutar por claridad y para garantizar tras un restore.
revoke all   on function public.mcp_oauth_read_v1(text, integer, uuid, text) from public, anon;
grant execute on function public.mcp_oauth_read_v1(text, integer, uuid, text) to authenticated;
