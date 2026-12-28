/**
 * /api/mcp/coupons — MCP privado de Ecocupon
 *
 * Protocolo: JSON-RPC 2.0 sobre HTTP POST (Streamable HTTP MCP).
 * Autenticación: Bearer <supabase_access_token> en el header Authorization.
 * Feature flag: ECOCUPON_MCP_ENABLED=true (si no está, responde 404).
 *
 * Herramientas disponibles:
 *   get_account             — plan, límites e integraciones del comercio
 *   list_coupons            — cupones propios (paginados)
 *   get_coupon              — detalle de un cupón propio
 *   get_coupon_metrics      — métricas de un cupón (vistas, compartidos, canjes)
 *   get_creative_assets     — recursos listos para distribuir de un cupón
 *   get_creative_history    — historial de piezas generadas de un cupón
 *   create_coupon           — crear cupón respetando límites y permisos del plan
 *   link_jumpseller_product — vincular cupón a producto de Jumpseller (Business)
 *   list_catalog            — catálogo Jumpseller conectado (Business)
 *   get_balance             — saldo mensual de composiciones Creative
 *   upload_photo            — foto propia del producto (binario base64)
 *   create_photo_reference  — URL firmada para subir imagen externa sin base64
 *   register_import         — registra la imagen subida con la URL firmada
 *   import_photo            — importa imagen externa (Canva/asistente) en base64
 *   generate_creative       — genera las tres piezas (compose sin IA / ai de pago)
 *   get_creative            — consulta formatos y estado de una generación
 *   preview_creative        — PNG privado de un formato
 *   save_creative           — guarda los tres formatos revisados
 *   share_creative          — enlace público de 30 días a una pieza guardada
 *   revoke_creative         — revoca los enlaces de un formato
 *
 * Las operaciones Creative delegan en el mismo servicio del dashboard
 * (lib/creative/service): sin lógica duplicada, mismas cuotas y gates.
 *
 * Seguridad:
 *   - Todos los permisos se verifican en servidor; no se confía en instrucciones
 *     del agente para omitir gates.
 *   - El plan efectivo se lee de la BD en cada request; no se cachea.
 *   - Las operaciones de connect pasan por assertProviderPlan antes de ejecutar.
 *   - Cada herramienta declara su plan mínimo en la descripción para que el
 *     agente pueda informar al usuario antes de intentar.
 */

import { createClient as createAnonClient } from "@supabase/supabase-js"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  effectivePlan,
  limitsFor,
  trialDaysLeft,
  PLAN_LIMITS,
  type PlanType,
} from "@/lib/plans"
import { readEffectivePlan } from "@/lib/plan-gate"
import { withPublicCouponLink } from "@/lib/mcp/public-coupon-link"
import { ready } from "@/lib/connect/providers"
import { validateSupabaseJwtClaims } from "@/lib/oauth/security"
import { isAllowedSupabaseLogoUrl } from "@/lib/security/url.mjs"
import { buildProductPrepState } from "@/lib/product-prep"
import { creative as runCreativeService } from "@/lib/creative/service"
import { SITE_URL } from "@/lib/site-url"

export const dynamic = "force-dynamic"

// ---------------------------------------------------------------------------
// Helpers de protocolo
// ---------------------------------------------------------------------------
const versions = ["2025-06-18", "2025-03-26", "2025-11-25"]
const serverVersion = "2.0.1"
const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function ok(id: unknown, result: unknown) {
  return Response.json({ jsonrpc: "2.0", id, result }, { headers: withCors() })
}
function err(id: unknown, code: number, message: string) {
  return Response.json({ jsonrpc: "2.0", id, error: { code, message } }, { headers: withCors() })
}
function toolError(text: string) {
  return { isError: true, content: [{ type: "text", text }] }
}
function toolOk(data: unknown) {
  const text = typeof data === "string" ? data : JSON.stringify(data)
  return { structuredContent: data, content: [{ type: "text", text }] }
}

// ---------------------------------------------------------------------------
// Definición de herramientas
// ---------------------------------------------------------------------------
const tools = [
  {
    name: "get_account",
    description:
      "Devuelve la identidad del comercio, el plan contratado, el plan efectivo, " +
      "estado de prueba y vencimientos, cupos consumidos y restantes, fecha de renovación, funcionalidades habilitadas " +
      "e integraciones disponibles. Llama esto primero para saber qué herramientas " +
      "puedes usar con este usuario.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "list_coupons",
    description:
      "Lista los cupones del comercio autenticado (paginados, 25 por página). " +
      "Devuelve id, título, código, descuento, descripción, condiciones, visibilidad " +
      "(draft/unlisted/public), vigencia, periodicidad de canje, métricas (vistas/compartidos/canjes), " +
      "producto Jumpseller vinculado y URL pública cuando está vigente. " +
      "Visibilidad: 'draft'=solo el dueño, 'unlisted'=accesible por enlace, 'public'=visible en cuponera.",
    inputSchema: {
      type: "object",
      properties: {
        offset: {
          type: "integer",
          description: "Número de cupones a saltar (default 0).",
          minimum: 0,
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "get_coupon",
    description:
      "Recupera un cupón individual por UUID o código. " +
      "Devuelve todos los campos: descripción, condiciones, visibilidad, periodicidad, " +
      "métricas, producto Jumpseller vinculado, imagen, QR y URL pública. " +
      "Usa esto tras list_coupons para ver el detalle completo o verificar un código específico.",
    inputSchema: {
      type: "object",
      properties: {
        coupon_id: { type: "string", description: "UUID del cupón. Use este o coupon_code." },
        coupon_code: { type: "string", description: "Código del cupón (ej: VERANO20). Use este o coupon_id." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "get_coupon_metrics",
    description:
      "Devuelve las métricas de un cupón: vistas, compartidos y canjes totales.",
    inputSchema: {
      type: "object",
      properties: {
        coupon_id: { type: "string", description: "UUID del cupón." },
      },
      required: ["coupon_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "get_creative_assets",
    description:
      "Devuelve los recursos publicitarios listos para distribuir de un cupón: " +
      "imagen descargable (URL absoluta), QR, enlace público, condiciones y texto comercial listo para copiar. " +
      "Informa qué falta para distribuir (imagen, publicación). " +
      "No genera imágenes; solo informa lo que ya existe. " +
      "Para importar una imagen de Canva o propia, usa el panel en /dashboard/crear.",
    inputSchema: {
      type: "object",
      properties: {
        coupon_id: { type: "string", description: "UUID del cupón." },
      },
      required: ["coupon_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "create_coupon",
    description:
      "Crea un cupón de descuento. Requiere plan Emprendedor o superior (50/mes Emprendedor, ilimitado Ecommerce y Agencia). No crea ni activa códigos en el checkout de tiendas externas. Los campos " +
      "logo_url y loyalty_goal solo están disponibles en planes pagados. " +
      "Si business_name no se especifica, se usa el nombre comercial de la cuenta.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", maxLength: 100 },
        business_name: { type: "string", maxLength: 100 },
        discount_percentage: { type: "integer", minimum: 1, maximum: 100 },
        coupon_code: {
          type: "string",
          pattern: "^[A-Z0-9_-]{3,32}$",
          description: "Solo mayúsculas, números, guión y guión bajo.",
        },
        description: { type: "string", maxLength: 500 },
        conditions: { type: "string", maxLength: 500, description: "Condiciones verificadas de la promoción, por ejemplo primera compra y vigencia." },
        is_public: {
          type: "boolean",
          description: "Si es true, aparece en la cuponera pública.",
        },
        redemption_period: {
          type: "string",
          enum: ["once", "daily", "weekly", "monthly", "unlimited"],
        },
        expires_campaign_at: {
          type: "string",
          description: "ISO 8601. Null para sin vencimiento.",
        },
        logo_url: {
          type: "string",
          description: "URL del logo en Supabase Storage. Solo planes pagados.",
        },
        loyalty_goal: {
          type: "integer",
          minimum: 2,
          maximum: 30,
          description: "Sellos para completar tarjeta de premios. Solo planes pagados.",
        },
        loyalty_prize: {
          type: "string",
          maxLength: 200,
          description: "Premio al completar la tarjeta. Solo Pro/Business.",
        },
      },
      required: ["title", "discount_percentage", "coupon_code"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "link_jumpseller_product",
    description:
      "Vincula un cupón a un producto del catálogo de Jumpseller. " +
      "Requiere Ecommerce o Agencia y una conexión de Jumpseller autorizada. No crea descuentos en el checkout de la tienda.",
    inputSchema: {
      type: "object",
      properties: {
        coupon_id: { type: "string", description: "UUID del cupón." },
        product_id: { type: "string", description: "UUID del producto en connect_products." },
      },
      required: ["coupon_id", "product_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  {
    name: "list_catalog",
    description:
      "Consulta el catálogo de productos sincronizados desde Jumpseller del comercio. " +
      "Devuelve id, título, SKU, precio, stock, imagen (prep_photo_available), estado de publicidad (prep_ad_status) y enlace de cada producto. " +
      "Usa esto antes de create_coupon para elegir el producto a promocionar. " +
      "Acepta un término de búsqueda opcional (ej: 'motul', 'aceite', 'pastillas'). " +
      "El catálogo puede ser grande: usa offset para paginar (20 por página). " +
      "Requiere plan Ecommerce de EcoCupon ($29.900/mes) y una tienda Jumpseller conectada en /integraciones.",
    inputSchema: {
      type: "object",
      properties: {
        search: {
          type: "string",
          description: "Término de búsqueda en título o SKU. Opcional.",
          maxLength: 100,
        },
        offset: {
          type: "integer",
          description: "Número de productos a saltar (default 0). Incrementa de 20 en 20 para paginar.",
          minimum: 0,
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "get_creative_history",
    description:
      "Historial de piezas gráficas generadas para un cupón: generaciones recientes con estado, " +
      "modalidad, formatos (1:1, 4:5, 9:16), vista previa y descarga cuando la promoción está publicada. " +
      "No genera piezas; muestra lo ya producido.",
    inputSchema: {
      type: "object",
      properties: { coupon_id: { type: "string", description: "UUID del cupón." } },
      required: ["coupon_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "get_balance",
    description:
      "Saldo mensual de composiciones Creative del comercio y modalidades disponibles (composición automática sin IA; IA solo si el servidor la tiene configurada).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "upload_photo",
    description:
      "Carga una foto del producto en base64 sin prefijo (máximo 10 MiB) y la asocia al cupón. Usa mime image/png, image/jpeg o image/webp.",
    inputSchema: {
      type: "object",
      properties: {
        coupon_id: { type: "string", description: "UUID del cupón." },
        mime: { type: "string", enum: ["image/png", "image/jpeg", "image/webp"] },
        base64: { type: "string", description: "Bytes de la imagen en base64, sin prefijo data:." },
      },
      required: ["coupon_id", "mime", "base64"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "create_photo_reference",
    description:
      "Devuelve una URL de carga firmada para subir la imagen externa directamente a Supabase Storage, sin pasar base64 por el modelo. Requiere coupon_id.",
    inputSchema: {
      type: "object",
      properties: { coupon_id: { type: "string", description: "UUID del cupón." } },
      required: ["coupon_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "register_import",
    description:
      "Registra la imagen ya subida con la URL firmada y la asocia al cupón. Requiere coupon_id y photo_id.",
    inputSchema: {
      type: "object",
      properties: {
        coupon_id: { type: "string", description: "UUID del cupón." },
        photo_id: { type: "string", description: "UUID de la foto entregado por create_photo_reference." },
      },
      required: ["coupon_id", "photo_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "import_photo",
    description:
      "Importa una imagen externa (por ejemplo la generada por el asistente del comercio o Canva) en base64 sin prefijo y la asocia al cupón.",
    inputSchema: {
      type: "object",
      properties: {
        coupon_id: { type: "string", description: "UUID del cupón." },
        mime: { type: "string", enum: ["image/png", "image/jpeg", "image/webp"] },
        base64: { type: "string", description: "Bytes de la imagen en base64, sin prefijo data:." },
      },
      required: ["coupon_id", "mime", "base64"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "generate_creative",
    description:
      "Genera las tres piezas (1:1, 4:5, 9:16) para la foto asociada. mode=compose usa composición automática sin IA; mode=ai requiere proveedor contratado. Consume una unidad del saldo mensual. Reutiliza request_id al reintentar (idempotencia).",
    inputSchema: {
      type: "object",
      properties: {
        photo_id: { type: "string", description: "UUID de la foto asociada al cupón." },
        request_id: { type: "string", description: "UUID estable por intención de generación." },
        mode: { type: "string", enum: ["compose", "ai"], description: "Modalidad de generación." },
      },
      required: ["photo_id", "request_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "get_creative",
    description: "Consulta formatos y estado de una generación (pending/ready/saved/failed).",
    inputSchema: {
      type: "object",
      properties: { generation_id: { type: "string", description: "UUID de la generación." } },
      required: ["generation_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "preview_creative",
    description: "Devuelve la imagen PNG privada de un formato para revisión antes de guardar.",
    inputSchema: {
      type: "object",
      properties: { piece_id: { type: "string", description: "UUID de la pieza." } },
      required: ["piece_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "save_creative",
    description: "Guarda los tres formatos revisados de una generación.",
    inputSchema: {
      type: "object",
      properties: { generation_id: { type: "string", description: "UUID de la generación." } },
      required: ["generation_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "share_creative",
    description:
      "Crea un enlace público de 30 días a una pieza guardada. No envía mensajes ni publica en redes: entrega el archivo para compartir.",
    inputSchema: {
      type: "object",
      properties: { piece_id: { type: "string", description: "UUID de la pieza guardada." } },
      required: ["piece_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "revoke_creative",
    description: "Revoca todos los enlaces públicos de un formato.",
    inputSchema: {
      type: "object",
      properties: { piece_id: { type: "string", description: "UUID de la pieza." } },
      required: ["piece_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
]

// ---------------------------------------------------------------------------
// Implementación de cada herramienta
// ---------------------------------------------------------------------------

async function toolGetAccount(
  userId: string,
  anonDb: any,
  oauthClient: boolean,
) {
  const { data: profile, error } = oauthClient
    ? await anonDb.rpc("mcp_oauth_read_v1", { operation: "get_account" })
    : await anonDb
    .from("profiles")
    .select("plan_type, trial_ends_at, plan_ends_at, email, business_name")
    .eq("id", userId)
    .single()

  if (error || !profile) return toolError("No se pudo consultar el perfil autorizado.")
  const storedPlan = profile.plan_type
  const plan = effectivePlan(storedPlan, profile.trial_ends_at, profile.plan_ends_at)
  const trialLeft = trialDaysLeft(profile?.trial_ends_at)
  const limits = limitsFor(plan)
  const used = typeof profile.coupons_used_this_month === "number" ? profile.coupons_used_this_month : null
  const remaining = limits.couponsPerMonth === null || used === null ? null : Math.max(0, limits.couponsPerMonth - used)

  // Leer integraciones del usuario (con admin client para bypassear RLS de connect)
  const admin = createAdminClient()
  let integrations: Record<string, { connected: boolean; label?: string; available: boolean }> = {
    instagram: { connected: false, available: false },
    jumpseller: { connected: false, available: false },
    omnisend: { connected: false, available: true },
  }
  let jumpsellerLabel: string | undefined
  if (admin) {
    const { data: accounts } = await admin
      .from("connect_accounts")
      .select("provider, label, synced_at, issue")
      .eq("owner_id", userId)
    for (const a of accounts ?? []) {
      const p = a.provider as keyof typeof integrations
      if (p === "jumpseller") jumpsellerLabel = a.label ?? undefined
      integrations[p] = {
        connected: true,
        label: a.label ?? undefined,
        available: integrations[p]?.available ?? true,
      }
    }
  }

  // Marcar disponibilidad según plan (agencia incluye todos los permisos de business)
  // La publicación automática queda fuera del alcance MCP RC1.
  integrations.instagram.available = false
  integrations.jumpseller.available =
    (plan === "business" || plan === "agencia") && ready("jumpseller")
  integrations.omnisend.available = ready("omnisend")

  // Fallback de identidad: si business_name está vacío, usar el nombre de la tienda conectada.
  const resolvedBusinessName =
    (profile?.business_name && profile.business_name.trim() !== "")
      ? profile.business_name
      : (jumpsellerLabel ?? null)

  // Detectar discrepancia integración conectada pero plan insuficiente.
  const jumpsellerConnected = integrations.jumpseller.connected
  const jumpsellerAvailable = integrations.jumpseller.available
  const integrationPlanMismatch: Array<{ integration: string; reason: string }> = []
  if (jumpsellerConnected && !jumpsellerAvailable) {
    integrationPlanMismatch.push({
      integration: "jumpseller",
      reason:
        "Tu tienda Jumpseller está conectada, pero tu plan actual (" +
        PLAN_LIMITS[plan].label +
        ") no incluye el catálogo de Ecommerce. Para usar list_catalog y link_jumpseller_product, " +
        "actualiza al plan Ecommerce de EcoCupon ($29.900/mes) en /dashboard/cuenta.",
    })
  }

  return toolOk({
    user_id: userId,
    email: profile?.email ?? null,
    business_name: resolvedBusinessName,
    business_name_source:
      (profile?.business_name && profile.business_name.trim() !== "")
        ? "profile"
        : jumpsellerLabel
          ? "jumpseller_integration"
          : "none",
    plan_stored: storedPlan,
    plan_effective: plan,
    plan_label: limits.label,
    trial_days_left: trialLeft,
    plan_ends_at: profile?.plan_ends_at ?? null,
    limits: {
      coupons_per_month: limits.couponsPerMonth,
      coupons_used_this_month: used,
      coupons_remaining: remaining,
      coupons_renews_at: profile.coupons_renews_at ?? null,
      coupons_unlimited: limits.couponsPerMonth === null,
      quota_timezone: "America/Santiago",
      logo: limits.logo,
      loyalty: limits.loyalty,
    },
    plan_features: {
      instagram: false,
      jumpseller: plan === "business" || plan === "agencia",
      omnisend: ready("omnisend"),
    },
    integrations,
    integration_plan_mismatch: integrationPlanMismatch,
    assistant_access: {
      // Acceso MCP privado incluido en los planes pagados.
      enabled: plan !== "free",
      plan_required: "Emprendedor o superior",
      verified_clients: ["Claude Code", "Codex CLI", "servidor stdio local"],
      pending_approval: ["Conector ChatGPT (en revisión de plataforma)"],
    },
    creative: {
      image_dashboard_available: process.env.CREATIVE_ENABLED === "true" &&
        Number(process.env.CREATIVE_MONTHLY_LIMIT) > 0,
      composition_local: process.env.CREATIVE_ENABLED === "true",
      external_import: process.env.CREATIVE_ENABLED === "true" && plan !== "free",
      catalog_photos: plan === "business" || plan === "agencia",
      paid_generation_available: process.env.CREATIVE_ENABLED === "true" &&
        !!(process.env.CREATIVE_PROVIDER_URL && process.env.CREATIVE_PROVIDER_KEY),
      generation_via_mcp: process.env.CREATIVE_ENABLED === "true" &&
        Number(process.env.CREATIVE_MONTHLY_LIMIT) > 0 && plan !== "free",
      generation_via_mcp_note: "generate_creative con mode=compose produce las tres piezas sin IA usando el mismo servicio del panel; mode=ai solo si el servidor tiene proveedor configurado.",
      video_via_mcp: false,
      video_dashboard_available: process.env.VIDEO_ENABLED === "true",
      video_status: process.env.VIDEO_ENABLED === "true" ? "beta" : "desactivado",
      dashboard_url: "https://www.ecocupon.cl/dashboard",
    },
    plan_labels: Object.fromEntries(
      Object.entries(PLAN_LIMITS).map(([k, v]) => [k, v.label]),
    ),
  })
}

async function toolListCoupons(userId: string, offset: number, anonDb: any, oauthClient: boolean) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 2147483647)
    return toolError("Offset inválido.")
  if (oauthClient) {
    const { data, error } = await anonDb.rpc("mcp_oauth_read_v1", {
      operation: "list_coupons", page_offset: offset,
    })
    if (error || !Array.isArray(data)) return toolError("No se pudieron leer los cupones autorizados.")
    return toolOk({ coupons: data })
  }
  // Sesión directa: seleccionar todos los campos relevantes + calcular visibilidad
  const fields = [
    "id", "title", "business_name", "discount_percentage", "coupon_code",
    "description", "conditions", "is_public", "redemption_period",
    "expires_campaign_at", "logo_url", "loyalty_goal", "loyalty_prize",
    "views", "shares_count", "generated_image_url", "store_discount_state", "created_at",
  ].join(",")
  const start = Math.max(0, offset)
  const { data, error } = await anonDb
    .from("coupons")
    .select(fields)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id")
    .range(start, start + 24)
  if (error) return toolError("No se pudieron leer los cupones.")
  const SITE = SITE_URL
  const enriched = (data ?? []).map((row: Record<string, unknown>) => {
    const expiry = row.expires_campaign_at as string | null
    const notExpired = !expiry || Date.parse(expiry) > Date.now()
    const publicUrl = row.is_public && notExpired ? `${SITE}/cupon/${row.id}` : null
    const imgUrl = typeof row.generated_image_url === "string" && row.generated_image_url.startsWith("/api/")
      ? `${SITE}${row.generated_image_url}` : (row.generated_image_url ?? null)
    // visibility: sin consulta de instancias en path directo para no ralentizar
    const visibility = row.is_public ? "public" : "draft"
    return { ...row, visibility, public_url: publicUrl, coupon_image_url: imgUrl, dashboard_url: `${SITE}/dashboard/${row.id}` }
  })
  return toolOk({ coupons: enriched })
}

async function toolGetCouponMetrics(userId: string, couponId: string, anonDb: any, oauthClient: boolean) {
  if (!UUID_RE.test(couponId)) return toolError("coupon_id inválido.")
  if (oauthClient) {
    const { data, error } = await anonDb.rpc("mcp_oauth_read_v1", {
      operation: "get_coupon_metrics", requested_coupon: couponId,
    })
    if (error) return toolError("No se pudieron consultar las métricas autorizadas.")
    return data ? toolOk(data) : toolError("Cupón no encontrado.")
  }
  const { data, error } = await anonDb
    .from("coupons")
    .select("id,views,shares_count")
    .eq("user_id", userId)
    .eq("id", couponId)
    .maybeSingle()
  if (error || !data) return toolError("Cupón no encontrado.")
  const admin = createAdminClient()
  if (!admin) return toolError("Servicio no disponible.")
  const { count } = await admin
    .from("redemptions")
    .select("id,coupon_instances!inner(coupon_id)", { count: "exact", head: true })
    .eq("coupon_instances.coupon_id", couponId)
  return toolOk({ ...data, redemptions: count ?? 0 })
}

async function toolCreateCoupon(
  userId: string,
  plan: PlanType,
  args: Record<string, unknown>,
  anonDb: any,
  oauthClient: boolean,
  profileBusinessName?: string | null,
) {
  const { title, discount_percentage, coupon_code,
    description, conditions, is_public, redemption_period, expires_campaign_at,
    logo_url, loyalty_goal, loyalty_prize } = args

  // business_name: usar el provisto, o el nombre comercial de la cuenta como default
  const rawBusinessName = args.business_name ?? profileBusinessName ?? null
  const business_name = rawBusinessName

  // Validación básica (en ambos paths)
  if (typeof title !== "string" || !title.trim() || title.length > 100)
    return toolError("El campo title es obligatorio y tiene máximo 100 caracteres.")
  if (typeof business_name !== "string" || !business_name.trim() || business_name.length > 100)
    return toolError("El campo business_name es obligatorio y tiene máximo 100 caracteres.")
  if (!Number.isInteger(discount_percentage) ||
      (discount_percentage as number) < 1 || (discount_percentage as number) > 100)
    return toolError("discount_percentage debe ser un entero entre 1 y 100.")
  if (typeof coupon_code !== "string" || !/^[A-Z0-9_-]{3,32}$/.test(coupon_code))
    return toolError("coupon_code solo admite mayúsculas, números, guión y guión bajo (3–32 caracteres).")

  if (conditions != null && (typeof conditions !== "string" || conditions.length > 500))
    return toolError("Las condiciones deben ser texto de hasta 500 caracteres.")

  const limits = limitsFor(plan)

  // Gate de plan: logo
  if (logo_url !== undefined && logo_url !== null && !limits.logo)
    return toolError("El logo personalizado requiere un plan pagado. Tu plan actual es " + PLAN_LIMITS[plan].label + ".")
  if (logo_url !== undefined && logo_url !== null) {
    if (typeof logo_url !== "string" || !isAllowedSupabaseLogoUrl(logo_url)) {
      return toolError("La URL del logo debe pertenecer al almacenamiento de EcoCupon (bucket logos).")
    }
  }

  // Gate de plan: loyalty
  if ((loyalty_goal !== undefined && loyalty_goal !== null) && !limits.loyalty)
    return toolError("La tarjeta de premios requiere un plan pagado. Tu plan actual es " + PLAN_LIMITS[plan].label + ".")

  // Tokens OAuth (client_id en JWT) usan la RPC security-definer que salta
  // la policy dashboard_session_only. Los gates de plan los aplica el trigger.
  if (oauthClient) {
    const { data, error } = await anonDb.rpc("mcp_oauth_write_v1", {
      p_operation: "create_coupon",
      p_params: {
        title: (title as string).trim(),
        business_name: (business_name as string).trim(),
        discount_percentage,
        coupon_code: (coupon_code as string).toUpperCase(),
        description: description ?? null,
        conditions: typeof conditions === "string" ? conditions.trim() : null,
        is_public: is_public === true,
        redemption_period: loyalty_goal ? "unlimited" : (redemption_period ?? "once"),
        expires_campaign_at: expires_campaign_at ?? null,
        logo_url: logo_url ?? null,
        loyalty_goal: loyalty_goal ?? null,
        loyalty_prize: loyalty_prize ?? null,
      },
    })
    if (error) {
      if (error.code === "23514" && error.message?.startsWith("Límite del plan alcanzado")) {
        const { data: current } = await anonDb.rpc("mcp_oauth_read_v1", { operation: "get_account" })
        if (current && typeof current.coupons_used_this_month === "number") {
          const currentLimits = limitsFor(current.effective_plan ?? current.plan_type)
          return toolError(`${currentLimits.label}: ${current.coupons_used_this_month}/${currentLimits.couponsPerMonth ?? "ilimitado"} cupones utilizados. Renovación: ${current.coupons_renews_at} (America/Santiago). Consulta /dashboard/cuenta.`)
        }
      }
      if (error.code === "check_violation" || error.code === "23514" || error.code === "P0001")
        return toolError(error.message)
      if (error.code === "23505")
        return toolError("Ya existe un cupón con ese código para este comercio.")
      if (error.code === "PGRST116" || error.message?.includes("invalid_parameter_value"))
        return toolError(error.message)
      return toolError("No se pudo crear el cupón: " + error.message)
    }
    return toolOk(withPublicCouponLink(data))
  }

  const fields = "id,title,business_name,discount_percentage,coupon_code,is_public,expires_campaign_at"
  const { data, error } = await anonDb.from("coupons").insert({
    user_id: userId,
    title: (title as string).trim(),
    business_name: (business_name as string).trim(),
    discount_percentage,
    coupon_code,
    description: typeof description === "string" ? description.trim() : "",
    conditions: typeof conditions === "string" ? conditions.trim() : null,
    is_public: is_public === true,
    redemption_period: loyalty_goal ? "unlimited" : (redemption_period ?? "once"),
    expires_campaign_at: expires_campaign_at ?? null,
    logo_url: logo_url ?? null,
    loyalty_goal: loyalty_goal ?? null,
    loyalty_prize: loyalty_prize ?? null,
  }).select(fields).single()

  if (error) {
    // El trigger de DB también bloquea loyalty y logo; devolvemos el mensaje de Postgres
    if (error.code === "check_violation" || error.code === "23514")
      return toolError(error.message)
    if (error.code === "23505")
      return toolError("Ya existe un cupón con ese código para este comercio.")
    return toolError("No se pudo crear el cupón: " + error.message)
  }
  return toolOk(withPublicCouponLink(data))
}

async function toolLinkJumpsellerProduct(
  userId: string,
  plan: PlanType,
  couponId: string,
  productId: string,
  anonDb: any,
  oauthClient: boolean,
) {
  if (plan !== "business" && plan !== "agencia")
    return toolError(
      "Vincular productos de Jumpseller requiere Ecommerce o Agencia. " +
      `Tu plan actual es ${PLAN_LIMITS[plan].label}. Actualiza en /dashboard/cuenta.`,
    )
  if (!UUID_RE.test(couponId)) return toolError("coupon_id inválido.")
  if (!UUID_RE.test(productId)) return toolError("product_id inválido.")
  if (!ready("jumpseller"))
    return toolError("La integración de Jumpseller no está configurada en este servidor.")

  const admin = createAdminClient()
  if (!admin) return toolError("Servicio no disponible.")

  // Verificar cupón pertenece al usuario
  const { data: coupon, error: couponError } = oauthClient
    ? await anonDb.rpc("mcp_oauth_read_v1", { operation: "get_coupon_metrics", requested_coupon: couponId })
    : await anonDb.from("coupons").select("id").eq("user_id", userId).eq("id", couponId).maybeSingle()
  if (couponError || !coupon) return toolError("Cupón no encontrado o no pertenece a este comercio.")

  const { data: account } = await admin
    .from("connect_accounts")
    .select("id")
    .eq("owner_id", userId)
    .eq("provider", "jumpseller")
    .maybeSingle()
  if (!account)
    return toolError(
      "No hay cuenta de Jumpseller conectada. Ve a /integraciones para autorizar.",
    )

  // Verificar que el producto pertenece a la cuenta de Jumpseller del usuario
  const { data: product } = await admin
    .from("connect_products")
    .select("id")
    .eq("account_id", account.id)
    .eq("id", productId)
    .maybeSingle()
  if (!product) return toolError("Producto no encontrado en el catálogo de Jumpseller del comercio.")

  const { error } = await admin
    .from("connect_offers")
    .upsert({ coupon_id: couponId, product_id: productId })
  if (error) return toolError("No se pudo vincular el producto: " + error.message)

  return toolOk({ ok: true, coupon_id: couponId, product_id: productId })
}

async function toolGetCoupon(
  userId: string,
  couponId: string | null,
  couponCode: string | null,
  anonDb: any,
  oauthClient: boolean,
) {
  if (!couponId && !couponCode)
    return toolError("Debe indicar coupon_id (UUID) o coupon_code.")
  if (couponId && !UUID_RE.test(couponId))
    return toolError("coupon_id inválido.")
  if (oauthClient) {
    const params: Record<string, unknown> = { operation: "get_coupon" }
    if (couponId) params.requested_coupon = couponId
    if (couponCode) params.requested_code = couponCode
    const { data, error } = await anonDb.rpc("mcp_oauth_read_v1", params)
    if (error) return toolError("No se pudo leer el cupón: " + error.message)
    if (!data || data.found === false) return toolError(data?.message ?? "Cupón no encontrado.")
    return toolOk(data)
  }
  // Sesión directa
  const SITE = SITE_URL
  const fields = [
    "id", "title", "business_name", "discount_percentage", "coupon_code",
    "description", "conditions", "is_public", "redemption_period",
    "expires_campaign_at", "logo_url", "loyalty_goal", "loyalty_prize",
    "views", "shares_count", "generated_image_url", "store_discount_state", "created_at",
  ].join(",")
  let query = anonDb.from("coupons").select(fields).eq("user_id", userId)
  if (couponId) query = query.eq("id", couponId)
  else query = query.ilike("coupon_code", couponCode!)
  const { data, error } = await query.maybeSingle()
  if (error || !data) return toolError("Cupón no encontrado.")
  const expiry = data.expires_campaign_at as string | null
  const notExpired = !expiry || Date.parse(expiry) > Date.now()
  const visibility = data.is_public ? "public" : "draft"
  const publicUrl = data.is_public && notExpired ? `${SITE}/cupon/${data.id}` : null
  const imgUrl = typeof data.generated_image_url === "string" && data.generated_image_url.startsWith("/api/")
    ? `${SITE}${data.generated_image_url}` : (data.generated_image_url ?? null)
  return toolOk({ ...data, found: true, visibility, public_url: publicUrl, coupon_image_url: imgUrl, dashboard_url: `${SITE}/dashboard/${data.id}` })
}

async function toolGetCreativeAssets(
  userId: string,
  couponId: string,
  anonDb: any,
  oauthClient: boolean,
) {
  if (!UUID_RE.test(couponId)) return toolError("coupon_id inválido.")
  if (oauthClient) {
    const { data, error } = await anonDb.rpc("mcp_oauth_read_v1", {
      operation: "get_creative_assets", requested_coupon: couponId,
    })
    if (error) return toolError("No se pudieron obtener los recursos: " + error.message)
    if (!data || data.found === false) return toolError("Cupón no encontrado.")
    return toolOk(data)
  }
  const SITE = SITE_URL
  const { data, error } = await anonDb
    .from("coupons")
    .select("id,title,business_name,coupon_code,discount_percentage,conditions,is_public,expires_campaign_at,generated_image_url,store_discount_state")
    .eq("user_id", userId).eq("id", couponId).maybeSingle()
  if (error || !data) return toolError("Cupón no encontrado.")
  const expiry = data.expires_campaign_at as string | null
  const notExpired = !expiry || Date.parse(expiry) > Date.now()
  const isPublic = data.is_public === true
  const publicUrl = isPublic && notExpired ? `${SITE}/cupon/${data.id}` : null
  const imgUrl = typeof data.generated_image_url === "string" && data.generated_image_url.startsWith("/api/")
    ? `${SITE}${data.generated_image_url}` : (data.generated_image_url ?? null)
  const missing: string[] = []
  if (!imgUrl) missing.push("imagen del cupón")
  if (!isPublic) missing.push("publicación del cupón")
  return toolOk({
    coupon_id: data.id,
    title: data.title,
    business_name: data.business_name,
    coupon_code: data.coupon_code,
    discount_percentage: data.discount_percentage,
    conditions: data.conditions ?? null,
    expires_campaign_at: data.expires_campaign_at ?? null,
    visibility: isPublic ? "public" : "draft",
    coupon_image_url: imgUrl,
    public_url: publicUrl,
    share_text: publicUrl
      ? `${data.discount_percentage}% de descuento en ${data.business_name}. Código: ${data.coupon_code}. Canjea aquí: ${publicUrl}`
      : null,
    dashboard_url: `${SITE}/dashboard/${data.id}`,
    ready_to_share: isPublic && !!imgUrl && notExpired,
    store_discount_state: data.store_discount_state ?? "pending_config",
    store_discount_status_text:
      (data.store_discount_state ?? "pending_config") === "confirmed_in_store"
        ? "Descuento confirmado en la tienda (configuración manual del comercio)."
        : (data.store_discount_state ?? "pending_config") === "order_associated"
          ? "Se registró un pedido de la tienda asociado a este código."
          : "Cupón creado en Ecocupon; el descuento en la tienda requiere configuración manual del código en Jumpseller.",
    missing,
  })
}

async function toolListCatalog(
  _userId: string,
  search: string | null,
  offset: number,
  anonDb: any,
) {
  if (!Number.isSafeInteger(offset) || offset < 0)
    return toolError("offset inválido.")
  const pageSize = 20
  const { data, error } = await anonDb.rpc("mcp_oauth_catalog_v1", {
    p_provider: "jumpseller",
    p_search: search || null,
    p_offset: offset,
    p_size: pageSize,
  })
  if (error) return toolError("No se pudo consultar el catálogo: " + error.message)

  // La RPC devuelve { connected, provider?, products, offset, page_size, total_count? }
  // — no un array directo. Desenvuelve el array de productos antes de enriquecer.
  if (!data?.connected) {
    return toolOk({
      connected: false,
      products: [],
      message: data?.message ?? "No hay una tienda Jumpseller conectada. Ve a /integraciones para autorizar.",
    })
  }

  const rawProducts: unknown[] = Array.isArray(data?.products) ? data.products : []
  const totalCount: number | null = typeof data?.total_count === "number" ? data.total_count : null
  const hasMore = totalCount !== null
    ? offset + pageSize < totalCount
    : rawProducts.length === pageSize

  // Enriquecer cada producto con el estado de preparación comercial.
  // Separación explícita: fotografía de catálogo vs creatividad publicitaria.
  const enriched = rawProducts.map((p: unknown) => {
    const state = buildProductPrepState({ product: p as Parameters<typeof buildProductPrepState>[0]["product"] })
    return {
      ...(p as Record<string, unknown>),
      prep_photo_source: state.photoSource,
      prep_photo_available: state.catalogPhotoUrl !== null,
      prep_ad_status: state.adCreativeStatus,
      prep_limitations: state.limitations,
    }
  })

  return toolOk({
    connected: true,
    provider: "jumpseller",
    products: enriched,
    offset,
    page_size: pageSize,
    // Conteos GLOBALES del catálogo filtrado (sin LIMIT/OFFSET) — de la RPC
    total_count: totalCount,
    global_with_image: typeof data?.global_with_image === "number" ? data.global_with_image : null,
    global_without_image: typeof data?.global_without_image === "number" ? data.global_without_image : null,
    // Conteos de PÁGINA (productos devueltos en esta llamada)
    page_photos_available: enriched.filter((p) => p.prep_photo_available).length,
    page_photos_missing: enriched.filter((p) => !p.prep_photo_available).length,
    has_more: hasMore,
  })
}

// ---------------------------------------------------------------------------
// Operaciones Creative remotas — mismo servicio que el dashboard
// ---------------------------------------------------------------------------
async function callCreativeService(
  req: Request,
  token: string,
  method: "GET" | "POST",
  pathname: string,
  body?: BodyInit,
  contentType?: string,
  idempotencyKey?: string,
): Promise<Response> {
  const headers: Record<string, string> = { Authorization: "Bearer " + token }
  if (contentType) headers["Content-Type"] = contentType
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey
  const target = new Request(new URL(pathname, req.url), {
    method, headers, body: body as BodyInit | undefined,
  })
  const segments = pathname.replace(/^\/api\/creative\/?/, "").split("/").filter(Boolean)
  try {
    return await runCreativeService(target, segments)
  } catch (error) {
    // El servicio del panel señala los errores lanzando Response JSON (401/403/
    // 404/409/413/429/503). Sin este puente, Next los convierte en 500 vacíos y
    // el cliente MCP pierde el mensaje honesto del gate o del estado.
    if (error instanceof Response) return error
    console.error("[mcp-creative]", error instanceof Error ? error.message : "error desconocido")
    return Response.json({ error: "Creative no disponible" }, { status: 503 })
  }
}

async function creativeToolResult(res: Response) {
  const type = res.headers.get("content-type") ?? ""
  if (type.startsWith("image/png")) {
    const bytes = Buffer.from(await res.arrayBuffer())
    return {
      structuredContent: { mimeType: "image/png", bytes: bytes.byteLength },
      content: [{ type: "image", mimeType: "image/png", data: bytes.toString("base64") }],
    }
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) return toolError(data?.error ?? `Creative respondió HTTP ${res.status}.`)
  return toolOk(data)
}

function requireUuidArg(value: unknown, field: string): string {
  const text = typeof value === "string" ? value : ""
  if (!UUID_RE.test(text)) throw new Error(field + " inválido.")
  return text
}

async function toolCreativeCall(
  req: Request,
  token: string,
  name: string,
  args: Record<string, unknown>,
) {
  switch (name) {
    case "get_balance":
      return creativeToolResult(await callCreativeService(req, token, "GET", "/api/creative/balance"))
    case "get_creative_history": {
      const couponId = requireUuidArg(args.coupon_id, "coupon_id")
      return creativeToolResult(await callCreativeService(req, token, "GET", `/api/creative/history/${couponId}`))
    }
    case "upload_photo":
    case "import_photo": {
      const couponId = requireUuidArg(args.coupon_id, "coupon_id")
      const mime = typeof args.mime === "string" ? args.mime : ""
      if (!["image/png", "image/jpeg", "image/webp"].includes(mime))
        return toolError("mime debe ser image/png, image/jpeg o image/webp.")
      const base64 = typeof args.base64 === "string" ? args.base64 : ""
      if (base64.length < 4 || base64.length > 13981016 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64))
        return toolError("base64 inválido o fuera del límite de 10 MiB.")
      const bytes = Buffer.from(base64, "base64")
      if (bytes.byteLength === 0 || bytes.byteLength > 10 * 1024 * 1024)
        return toolError("La imagen supera 10 MiB.")
      const action = name === "upload_photo" ? "photos" : "imports"
      return creativeToolResult(await callCreativeService(
        req, token, "POST", `/api/creative/${action}/${couponId}`, new Uint8Array(bytes), mime,
      ))
    }
    case "create_photo_reference": {
      const couponId = requireUuidArg(args.coupon_id, "coupon_id")
      return creativeToolResult(await callCreativeService(
        req, token, "POST", `/api/creative/upload-urls/${couponId}`, "{}", "application/json",
      ))
    }
    case "register_import": {
      const couponId = requireUuidArg(args.coupon_id, "coupon_id")
      const photoId = requireUuidArg(args.photo_id, "photo_id")
      return creativeToolResult(await callCreativeService(
        req, token, "POST", `/api/creative/imports/${photoId}/complete`,
        JSON.stringify({ couponId }), "application/json",
      ))
    }
    case "generate_creative": {
      const photoId = requireUuidArg(args.photo_id, "photo_id")
      const requestId = requireUuidArg(args.request_id, "request_id")
      const mode = args.mode === "ai" ? "ai" : "compose"
      return creativeToolResult(await callCreativeService(
        req, token, "POST", "/api/creative/generations",
        JSON.stringify({ photoId, mode }), "application/json", requestId,
      ))
    }
    case "get_creative": {
      const generationId = requireUuidArg(args.generation_id, "generation_id")
      return creativeToolResult(await callCreativeService(req, token, "GET", `/api/creative/generations/${generationId}`))
    }
    case "preview_creative": {
      const pieceId = requireUuidArg(args.piece_id, "piece_id")
      return creativeToolResult(await callCreativeService(req, token, "GET", `/api/creative/pieces/${pieceId}/preview`))
    }
    case "save_creative": {
      const generationId = requireUuidArg(args.generation_id, "generation_id")
      return creativeToolResult(await callCreativeService(
        req, token, "POST", `/api/creative/generations/${generationId}/save`, "{}", "application/json",
      ))
    }
    case "share_creative": {
      const pieceId = requireUuidArg(args.piece_id, "piece_id")
      return creativeToolResult(await callCreativeService(
        req, token, "POST", `/api/creative/pieces/${pieceId}/links`, "{}", "application/json",
      ))
    }
    case "revoke_creative": {
      const pieceId = requireUuidArg(args.piece_id, "piece_id")
      return creativeToolResult(await callCreativeService(
        req, token, "POST", `/api/creative/pieces/${pieceId}/revoke`, "{}", "application/json",
      ))
    }
  }
  return toolError("Operación Creative no soportada.")
}

// ---------------------------------------------------------------------------
// Handler principal
// ---------------------------------------------------------------------------
export async function POST(req: Request) {
  if (process.env.ECOCUPON_MCP_ENABLED !== "true")
    return new Response(null, { status: 404, headers: withCors() })

  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 415, headers: withCors() })
  if (Number(req.headers.get("content-length")) > 32768)
    return new Response(null, { status: 413, headers: withCors() })

  const msg = await req.json().catch(() => null)
  const id = msg?.id ?? null

  if (msg?.jsonrpc !== "2.0" || typeof msg.method !== "string")
    return err(id, -32600, "Solicitud no válida")
  if (id === null) return new Response(null, { status: 202, headers: withCors() })
  if (typeof id !== "string" && !Number.isSafeInteger(id))
    return err(id, -32600, "Identificador no válido")

  // Handshake
  if (msg.method === "initialize")
    return ok(id, {
      protocolVersion: versions.includes(msg.params?.protocolVersion)
        ? msg.params.protocolVersion
        : versions[0],
      serverInfo: { name: "ecocupon-private", version: serverVersion },
      capabilities: { tools: {} },
      instructions: "Bienvenido a EcoCupon.cl. Conversa en español. Empieza por consultar la cuenta (get_account) y explicar su plan. En Emprendedor ($9.000/mes o $80.000/año), el comercio crea promociones manuales con imagen propia o de Canva; Instagram es opcional y se gestiona desde integraciones. En Ecommerce ($29.900/mes), consulta el catálogo Jumpseller autorizado si está conectado y precompara el estado de cada producto (fotografía de catálogo vs pieza publicitaria). Guía hacia compartir el enlace o QR y revisar métricas según el plan. No solicites configuración técnica. La preparación de publicidad gráfica está disponible desde MCP: consulta get_balance, sube o importa la foto (upload_photo, create_photo_reference + register_import, import_photo), genera con generate_creative mode=compose (sin IA; mode=ai solo si paid_generation_available), revisa con preview_creative/get_creative, guarda con save_creative y comparte el archivo con share_creative; revoca con revoke_creative. Revisa get_creative_history para ver lo ya producido. El video publicitario sigue en beta del panel: no prometas generación de video por MCP. Ninguna acción publica automáticamente en redes sociales: compartir entrega archivo o enlace, no una publicación confirmada. Si business_name es null o vacío, usa el nombre de la tienda conectada (integrations.jumpseller.label) para identificar al comercio. Si integration_plan_mismatch no está vacío, explica claramente la discrepancia antes de intentar herramientas que requieren ese plan. Si list_catalog devuelve has_more:true, informa al comercio cuántos productos hay en total y ofrece paginar.",
    })
  if (msg.method === "ping") return ok(id, {})
  if (msg.method === "tools/list") return ok(id, { tools })
  if (msg.method !== "tools/call") return err(id, -32601, "Método no encontrado")

  // ── Autenticación OAuth 2.1 ──────────────────────────────────────────────
  // La spec MCP 2025-06-18 (RFC 9728) exige:
  //   - HTTP 401 (no 200) cuando falta o es inválido el Bearer
  //   - WWW-Authenticate con resource_metadata para que el cliente
  //     descubra automáticamente el Authorization Server
  //
  // resource_metadata apunta a nuestro /.well-known/oauth-protected-resource,
  // que a su vez declara Supabase Auth como AS.
  const SITE = SITE_URL
  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const RESOURCE_METADATA = `${SITE}/.well-known/oauth-protected-resource`

  function unauthorized(detail: string) {
    return new Response(
      JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32001, message: detail } }),
      {
        status: 401,
        headers: withCors({
          "Content-Type": "application/json",
          "WWW-Authenticate": `Bearer realm="ecocupon", resource_metadata="${RESOURCE_METADATA}"`,
        }),
      },
    )
  }

  const auth = req.headers.get("authorization")
  if (!auth?.startsWith("Bearer "))
    return unauthorized("Se requiere autenticación: Authorization: Bearer <token>")

  const token = auth.slice(7)

  const expectedIssuer = `${SUPABASE_URL}/auth/v1`
  const claims = validateSupabaseJwtClaims(token, expectedIssuer)
  if (!claims.ok) {
    return unauthorized(claims.reason)
  }
  const tokenPayload = claims.payload

  // Validar con Supabase (firma criptográfica + RLS).
  const anonDb = createAnonClient(
    SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { headers: { Authorization: auth } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  )

  const { data: { user } } = await anonDb.auth.getUser(token)
  if (!user || user.id !== tokenPayload.sub)
    return unauthorized("Token inválido o sesión expirada. El agente debe reautenticarse.")

  // ── Fin de autenticación ─────────────────────────────────────────────────

  // Every OAuth client uses the same restricted read RPC. RLS continues to
  // deny direct dashboard table access to tokens with client_id.
  const oauthClient = claims.isOAuthClient
  let oauthPlan: PlanType | undefined
  if (oauthClient) {
    const { data: profile, error: consentError } = await anonDb.rpc("mcp_oauth_read_v1", {
      operation: "get_account",
    })
    if (consentError?.code === "42501") {
      return unauthorized("Consent OAuth revocado o expirado. El agente debe reautenticarse.")
    }
    if (consentError || !profile) {
      return ok(id, toolError("No se pudo consultar el perfil autorizado. No se ejecutó la operación."))
    }
    oauthPlan = effectivePlan(profile.plan_type, profile.trial_ends_at, profile.plan_ends_at)
  }

  const toolName: string = msg.params?.name
  const args: Record<string, unknown> = msg.params?.arguments ?? {}

  const tool = tools.find((t) => t.name === toolName)
  if (!tool) return err(id, -32602, `Herramienta desconocida: ${toolName}`)

  // ── Plan efectivo: el acceso MCP privado es parte de los planes pagados ────
  const plan = oauthPlan ?? await readEffectivePlan(anonDb as Parameters<typeof readEffectivePlan>[0], user.id)
  const PLAN_RANK: Record<PlanType, number> = { free: 0, pro: 1, business: 2, agencia: 3 }
  const TOOL_MINIMUM: Record<string, PlanType> = {
    list_coupons: "pro",
    get_coupon: "pro",
    get_coupon_metrics: "pro",
    get_creative_assets: "pro",
    get_creative_history: "pro",
    create_coupon: "pro",
    link_jumpseller_product: "business",
    list_catalog: "business",
    get_balance: "pro",
    upload_photo: "pro",
    create_photo_reference: "pro",
    register_import: "pro",
    import_photo: "pro",
    generate_creative: "pro",
    get_creative: "pro",
    preview_creative: "pro",
    save_creative: "pro",
    share_creative: "pro",
    revoke_creative: "pro",
  }
  const minimum = TOOL_MINIMUM[toolName]
  if (minimum && PLAN_RANK[plan] < PLAN_RANK[minimum]) {
    const minLabel = PLAN_LIMITS[minimum].label
    const curLabel = PLAN_LIMITS[plan].label
    // Mensaje diferenciado según herramienta para no confundir planes EcoCupon con planes Jumpseller.
    const upgradeHint =
      toolName === "list_catalog" || toolName === "link_jumpseller_product"
        ? `Esta operación requiere el plan ${minLabel} de EcoCupon ($29.900/mes). ` +
          `Tu plan actual de EcoCupon es ${curLabel}. ` +
          "Nota: esto es independiente de tu plan de Jumpseller — necesitas actualizar tu suscripción en EcoCupon (/dashboard/cuenta)."
        : `Esta operación requiere el plan ${minLabel} de EcoCupon o superior. ` +
          `Tu plan actual es ${curLabel}. Actualiza en /dashboard/cuenta.`
    return ok(id, toolError(upgradeHint))
  }

  // Leer perfil para business_name default en create_coupon (evita round-trip extra si ya lo tenemos)
  let profileBusinessName: string | null = null
  if (toolName === "create_coupon" && !args.business_name) {
    if (oauthClient) {
      // oauthPlan ya fue calculado con get_account; re-leer es barato
      const { data: p } = await anonDb.rpc("mcp_oauth_read_v1", { operation: "get_account" })
      if (p?.business_name) profileBusinessName = p.business_name
      // fallback: label de Jumpseller ya no está disponible aquí sin admin — se omite
    } else {
      const { data: p } = await anonDb.from("profiles").select("business_name").eq("id", user.id).maybeSingle()
      if (p?.business_name) profileBusinessName = p.business_name
    }
  }

  switch (toolName) {
    case "get_account":
      return ok(id, await toolGetAccount(user.id, anonDb, oauthClient))
    case "list_coupons":
      return ok(id, await toolListCoupons(user.id, Number(args.offset ?? 0), anonDb, oauthClient))
    case "get_coupon":
      return ok(id, await toolGetCoupon(
        user.id,
        typeof args.coupon_id === "string" ? args.coupon_id : null,
        typeof args.coupon_code === "string" ? args.coupon_code.trim() : null,
        anonDb,
        oauthClient,
      ))
    case "get_coupon_metrics":
      return ok(id, await toolGetCouponMetrics(user.id, String(args.coupon_id ?? ""), anonDb, oauthClient))
    case "get_creative_assets":
      return ok(id, await toolGetCreativeAssets(user.id, String(args.coupon_id ?? ""), anonDb, oauthClient))
    case "get_creative_history":
    case "get_balance":
    case "upload_photo":
    case "create_photo_reference":
    case "register_import":
    case "import_photo":
    case "generate_creative":
    case "get_creative":
    case "preview_creative":
    case "save_creative":
    case "share_creative":
    case "revoke_creative":
      return ok(id, await toolCreativeCall(req, token, toolName, args))
    case "list_catalog":
      return ok(id, await toolListCatalog(
        user.id,
        typeof args.search === "string" ? args.search.slice(0, 100) : null,
        Number(args.offset ?? 0),
        anonDb,
      ))
  }

  // Writes: tokens OAuth usan la RPC security-definer (salta dashboard_session_only).
  // Los gates de plan se aplican tanto en el route como en el trigger de BD.
  // `plan` ya quedó resuelto arriba para el gate de acceso MCP.
  let result: any
  switch (toolName) {
    case "create_coupon":
      result = await toolCreateCoupon(user.id, plan, args, anonDb, oauthClient, profileBusinessName)
      break
    case "link_jumpseller_product":
      result = await toolLinkJumpsellerProduct(
        user.id, plan,
        String(args.coupon_id ?? ""),
        String(args.product_id ?? ""),
        anonDb,
        oauthClient,
      )
      break
    default:
      return err(id, -32602, "Herramienta no implementada")
  }

  return ok(id, result)
}

// Transporte Streamable HTTP sin estado:
//   - Los clientes MCP (Accept JSON o versionados) reciben 405 con Allow en
//     GET: antes respondíamos 307 a /integraciones y el escáner del portal
//     seguía un redirect HTML sin terminar. La redirección amable se mantiene
//     solo para navegadores (Accept text/html).
//   - OPTIONS/POST/GET/DELETE exponen CORS explícito para que el preflight del
//     portal (chatgpt.com) no quede pendiente: sin credenciales (Bearer
//     explícito), wildcard es seguro.
//   - DELETE responde 204: sesión stateless, cierre limpio para escáneres.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, MCP-Protocol-Version, Idempotency-Key, Origin, X-Worker-Id",
  "Access-Control-Expose-Headers": "MCP-Session-Id, WWW-Authenticate",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
}

function withCors(headers: Record<string, string> = {}) {
  return { ...CORS, ...headers }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: withCors() })
}

export function DELETE() {
  return new Response(null, { status: 204, headers: withCors() })
}

// Navegador humano → guía de integraciones. Cliente MCP/escáner → 405+Allow.
export function GET(req: Request) {
  const accept = req.headers.get("accept") ?? ""
  if (accept.includes("text/html")) {
    return new Response(null, {
      status: 307,
      headers: withCors({ Location: "/integraciones", "Cache-Control": "no-store" }),
    })
  }
  return new Response(null, {
    status: 405,
    headers: withCors({ Allow: "POST, OPTIONS", "Cache-Control": "no-store" }),
  })
}
