/**
 * /api/mcp/coupons — MCP privado de Ecocupon
 *
 * Protocolo: JSON-RPC 2.0 sobre HTTP POST (Streamable HTTP MCP).
 * Autenticación: Bearer <supabase_access_token> en el header Authorization.
 * Feature flag: ECOCUPON_MCP_ENABLED=true (si no está, responde 404).
 *
 * Herramientas disponibles:
 *   get_account            — plan, límites e integraciones del comercio
 *   list_coupons           — cupones propios (paginados)
 *   get_coupon_metrics     — métricas de un cupón (vistas, compartidos, canjes)
 *   create_coupon          — crear cupón respetando límites y permisos del plan
 *   publish_to_instagram   — publicar cupón en Instagram (Pro/Business)
 *   link_jumpseller_product— vincular cupón a producto de Jumpseller (Business)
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
import { checked, db, publish } from "@/lib/connect/service"
import { ready } from "@/lib/connect/providers"

export const dynamic = "force-dynamic"

// ---------------------------------------------------------------------------
// Helpers de protocolo
// ---------------------------------------------------------------------------
const versions = ["2025-06-18", "2025-03-26", "2025-11-25"]
const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function ok(id: unknown, result: unknown) {
  return Response.json({ jsonrpc: "2.0", id, result })
}
function err(id: unknown, code: number, message: string) {
  return Response.json({ jsonrpc: "2.0", id, error: { code, message } })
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
      "estado de prueba y vencimientos, límites de cupones, funcionalidades habilitadas " +
      "e integraciones disponibles. Llama esto primero para saber qué herramientas " +
      "puedes usar con este usuario.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "list_coupons",
    description:
      "Lista los cupones del comercio autenticado (paginados, 25 por página). " +
      "Devuelve id, título, código, descuento, estado público y vencimiento.",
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
    name: "create_coupon",
    description:
      "Crea un cupón de descuento. Respeta los límites del plan (3/mes sin " +
      "suscripción, 50/mes Instagram, ilimitado Jumpseller y Agencia). Los campos " +
      "logo_url y loyalty_goal solo están disponibles en planes pagados.",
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
      required: ["title", "business_name", "discount_percentage", "coupon_code"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "publish_to_instagram",
    description:
      "Publica el cupón en la cuenta de Instagram conectada. " +
      "Requiere plan Pro o Business y una conexión de Instagram autorizada. " +
      "En plan Gratis devuelve error 403.",
    inputSchema: {
      type: "object",
      properties: {
        coupon_id: { type: "string", description: "UUID del cupón a publicar." },
      },
      required: ["coupon_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  },
  {
    name: "link_jumpseller_product",
    description:
      "Vincula un cupón a un producto del catálogo de Jumpseller. " +
      "Requiere plan Business y una conexión de Jumpseller autorizada. " +
      "En planes Gratis o Pro devuelve error 403.",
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
      "Devuelve id, título, SKU, precio, stock, imagen y enlace de cada producto. " +
      "Usa esto antes de create_coupon para elegir el producto a promocionar. " +
      "Acepta un término de búsqueda opcional (ej: 'motul', 'aceite', 'pastillas').",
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
          description: "Número de productos a saltar (default 0).",
          minimum: 0,
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
]

// ---------------------------------------------------------------------------
// Implementación de cada herramienta
// ---------------------------------------------------------------------------

async function toolGetAccount(
  userId: string,
  anonDb: any,
  chatGPT: boolean,
) {
  const { data: profile, error } = chatGPT
    ? await anonDb.rpc("mcp_chatgpt_read_v1", { operation: "get_account" })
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

  // Leer integraciones del usuario (con admin client para bypassear RLS de connect)
  const admin = createAdminClient()
  let integrations: Record<string, { connected: boolean; label?: string; available: boolean }> = {
    instagram: { connected: false, available: false },
    jumpseller: { connected: false, available: false },
    omnisend: { connected: false, available: true },
  }
  if (admin) {
    const { data: accounts } = await admin
      .from("connect_accounts")
      .select("provider, label, synced_at, issue")
      .eq("owner_id", userId)
    for (const a of accounts ?? []) {
      const p = a.provider as keyof typeof integrations
      integrations[p] = {
        connected: true,
        label: a.label ?? undefined,
        available: integrations[p]?.available ?? true,
      }
    }
  }

  // Marcar disponibilidad según plan (agencia incluye todos los permisos de business)
  integrations.instagram.available =
    (plan === "pro" || plan === "business" || plan === "agencia") && ready("instagram")
  integrations.jumpseller.available =
    (plan === "business" || plan === "agencia") && ready("jumpseller")
  integrations.omnisend.available = ready("omnisend")

  return toolOk({
    user_id: userId,
    email: profile?.email ?? null,
    business_name: profile?.business_name ?? null,
    plan_stored: storedPlan,
    plan_effective: plan,
    trial_days_left: trialLeft,
    plan_ends_at: profile?.plan_ends_at ?? null,
    limits: {
      coupons_per_month: limits.couponsPerMonth,
      logo: limits.logo,
      loyalty: limits.loyalty,
    },
    plan_features: {
      instagram: plan === "pro" || plan === "business" || plan === "agencia",
      jumpseller: plan === "business" || plan === "agencia",
      omnisend: true,
    },
    integrations,
    assistant_access: {
      // Acceso MCP privado incluido en los planes pagados.
      enabled: plan !== "free",
      plan_required: "Instagram o superior",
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
      generation_via_mcp: process.env.ECOCUPON_MCP_ENABLED === "true",
      video_dashboard_available: false,
      dashboard_url: "https://www.ecocupon.cl/dashboard",
    },
    plan_labels: Object.fromEntries(
      Object.entries(PLAN_LIMITS).map(([k, v]) => [k, v.label]),
    ),
  })
}

async function toolListCoupons(userId: string, offset: number, anonDb: any, chatGPT: boolean) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 2147483647)
    return toolError("Offset inválido.")
  if (chatGPT) {
    const { data, error } = await anonDb.rpc("mcp_chatgpt_read_v1", {
      operation: "list_coupons", page_offset: offset,
    })
    if (error || !Array.isArray(data)) return toolError("No se pudieron leer los cupones autorizados.")
    return toolOk({ coupons: data })
  }
  const fields = "id,title,business_name,discount_percentage,coupon_code,is_public,expires_campaign_at"
  const start = Math.max(0, offset)
  const { data, error } = await anonDb
    .from("coupons")
    .select(fields)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id")
    .range(start, start + 24)
  if (error) return toolError("No se pudieron leer los cupones.")
  return toolOk({ coupons: data ?? [] })
}

async function toolGetCouponMetrics(userId: string, couponId: string, anonDb: any, chatGPT: boolean) {
  if (!UUID_RE.test(couponId)) return toolError("coupon_id inválido.")
  if (chatGPT) {
    const { data, error } = await anonDb.rpc("mcp_chatgpt_read_v1", {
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
) {
  const { title, business_name, discount_percentage, coupon_code,
    description, is_public, redemption_period, expires_campaign_at,
    logo_url, loyalty_goal, loyalty_prize } = args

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

  const limits = limitsFor(plan)

  // Gate de plan: logo
  if (logo_url !== undefined && logo_url !== null && !limits.logo)
    return toolError("El logo personalizado requiere un plan pagado. Tu plan actual es " + PLAN_LIMITS[plan].label + ".")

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
        is_public: is_public === true,
        redemption_period: loyalty_goal ? "unlimited" : (redemption_period ?? "once"),
        expires_campaign_at: expires_campaign_at ?? null,
        logo_url: logo_url ?? null,
        loyalty_goal: loyalty_goal ?? null,
        loyalty_prize: loyalty_prize ?? null,
      },
    })
    if (error) {
      if (error.code === "check_violation" || error.code === "23514" || error.code === "P0001")
        return toolError(error.message)
      if (error.code === "23505")
        return toolError("Ya existe un cupón con ese código para este comercio.")
      if (error.code === "PGRST116" || error.message?.includes("invalid_parameter_value"))
        return toolError(error.message)
      return toolError("No se pudo crear el cupón: " + error.message)
    }
    return toolOk(data)
  }

  const fields = "id,title,business_name,discount_percentage,coupon_code,is_public,expires_campaign_at"
  const { data, error } = await anonDb.from("coupons").insert({
    user_id: userId,
    title: (title as string).trim(),
    business_name: (business_name as string).trim(),
    discount_percentage,
    coupon_code,
    description: typeof description === "string" ? description.trim() : "",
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
  return toolOk(data)
}

async function toolPublishToInstagram(
  userId: string,
  plan: PlanType,
  couponId: string,
  anonDb: any,
) {
  if (plan === "free")
    return toolError(
      "Publicar en Instagram requiere el plan Instagram o superior. " +
      "Tu plan actual es " + PLAN_LIMITS[plan].label + ". Actualiza en /dashboard/cuenta.",
    )
  if (!UUID_RE.test(couponId)) return toolError("coupon_id inválido.")
  if (!ready("instagram"))
    return toolError("La integración de Instagram no está configurada en este servidor.")

  const admin = createAdminClient()
  if (!admin) return toolError("Servicio no disponible.")

  // Verificar que el cupón pertenece al usuario
  const { data: coupon } = await anonDb
    .from("coupons")
    .select("id,title,coupon_code,business_name,discount_percentage,expires_campaign_at")
    .eq("user_id", userId)
    .eq("id", couponId)
    .maybeSingle()
  if (!coupon) return toolError("Cupón no encontrado o no pertenece a este comercio.")

  const { data: account } = await admin
    .from("connect_accounts")
    .select()
    .eq("owner_id", userId)
    .eq("provider", "instagram")
    .maybeSingle()
  if (!account)
    return toolError(
      "No hay cuenta de Instagram conectada. Ve a /integraciones para autorizar.",
    )

  try {
    await publish(account, coupon)
    return toolOk({ ok: true, coupon_id: coupon.id, platform: "instagram" })
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Error al publicar"
    return toolError(msg)
  }
}

async function toolLinkJumpsellerProduct(
  userId: string,
  plan: PlanType,
  couponId: string,
  productId: string,
  anonDb: any,
) {
  if (plan !== "business" && plan !== "agencia")
    return toolError(
      "Vincular productos de Jumpseller requiere el plan Jumpseller o Agencia. " +
      `Tu plan actual es ${PLAN_LIMITS[plan].label}. Actualiza en /dashboard/cuenta.`,
    )
  if (!UUID_RE.test(couponId)) return toolError("coupon_id inválido.")
  if (!UUID_RE.test(productId)) return toolError("product_id inválido.")
  if (!ready("jumpseller"))
    return toolError("La integración de Jumpseller no está configurada en este servidor.")

  const admin = createAdminClient()
  if (!admin) return toolError("Servicio no disponible.")

  // Verificar cupón pertenece al usuario
  const { data: coupon } = await anonDb
    .from("coupons")
    .select("id")
    .eq("user_id", userId)
    .eq("id", couponId)
    .maybeSingle()
  if (!coupon) return toolError("Cupón no encontrado o no pertenece a este comercio.")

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
  return toolOk(data)
}

// ---------------------------------------------------------------------------
// Handler principal
// ---------------------------------------------------------------------------
export async function POST(req: Request) {
  if (process.env.ECOCUPON_MCP_ENABLED !== "true")
    return new Response(null, { status: 404 })

  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 415 })
  if (Number(req.headers.get("content-length")) > 32768)
    return new Response(null, { status: 413 })

  const msg = await req.json().catch(() => null)
  const id = msg?.id ?? null

  if (msg?.jsonrpc !== "2.0" || typeof msg.method !== "string")
    return err(id, -32600, "Solicitud no válida")
  if (id === null) return new Response(null, { status: 202 })
  if (typeof id !== "string" && !Number.isSafeInteger(id))
    return err(id, -32600, "Identificador no válido")

  // Handshake
  if (msg.method === "initialize")
    return ok(id, {
      protocolVersion: versions.includes(msg.params?.protocolVersion)
        ? msg.params.protocolVersion
        : versions[0],
      serverInfo: { name: "ecocupon-private", version: "2.0.0" },
      capabilities: { tools: {} },
      instructions: "Bienvenido a EcoCupon.cl. Conversa en español. Empieza por consultar la cuenta y ofrece ver cupones, crear una promoción o revisar resultados según sus permisos. No solicites configuración técnica. El acceso con asistentes externos está incluido en los planes pagados; la generación de video no está disponible y la generación de imágenes con IA solo opera si el comercio la contrata aparte.",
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
  const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://www.ecocupon.cl"
  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const RESOURCE_METADATA = `${SITE}/.well-known/oauth-protected-resource`

  function unauthorized(detail: string) {
    return new Response(
      JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32001, message: detail } }),
      {
        status: 401,
        headers: {
          "Content-Type": "application/json",
          "WWW-Authenticate": `Bearer realm="ecocupon", resource_metadata="${RESOURCE_METADATA}"`,
        },
      },
    )
  }

  const auth = req.headers.get("authorization")
  if (!auth?.startsWith("Bearer "))
    return unauthorized("Se requiere autenticación: Authorization: Bearer <token>")

  const token = auth.slice(7)

  // Decodificamos el JWT para verificar issuer y expiración antes de llamar
  // a Supabase (evita una llamada de red innecesaria con tokens malformados).
  let tokenPayload: Record<string, unknown> | null = null
  try {
    const parts = token.split(".")
    if (parts.length === 3) {
      tokenPayload = JSON.parse(
        Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString(),
      )
    }
  } catch {
    return unauthorized("Token con formato inválido.")
  }

  // Verificar issuer: debe ser el AS de Supabase de este proyecto.
  const expectedIssuer = `${SUPABASE_URL}/auth/v1`
  if (tokenPayload?.iss !== expectedIssuer) {
    return unauthorized(`Token emitido por un issuer no autorizado. Esperado: ${expectedIssuer}`)
  }

  // Verificar expiración por adelantado (Supabase también lo hace, pero
  // devolver un mensaje claro mejora la experiencia del agente).
  const exp = typeof tokenPayload?.exp === "number" ? tokenPayload.exp : 0
  if (exp > 0 && exp <= Math.floor(Date.now() / 1000)) {
    return unauthorized("Token expirado. El agente debe renovarlo con el refresh_token.")
  }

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
  if (!user)
    return unauthorized("Token inválido o sesión expirada. El agente debe reautenticarse.")

  // ── Fin de autenticación ─────────────────────────────────────────────────

  // Lecturas con client_id del conector ChatGPT usan la RPC con scope estricto.
  const chatGPT = tokenPayload?.client_id === "b708dc2a-b80f-4844-9475-f882802c9efa"

  // Cualquier token con client_id OAuth va por RPCs que validan consent activo.
  // Esto cubre Kiro, Codex, ChatGPT y clientes registrados dinámicamente.
  const oauthClient = typeof tokenPayload?.client_id === "string" && tokenPayload.client_id.length > 0

  const toolName: string = msg.params?.name
  const args: Record<string, unknown> = msg.params?.arguments ?? {}

  const tool = tools.find((t) => t.name === toolName)
  if (!tool) return err(id, -32602, `Herramienta desconocida: ${toolName}`)

  // ── Plan efectivo: el acceso MCP privado es parte de los planes pagados ────
  const plan = await readEffectivePlan(anonDb as Parameters<typeof readEffectivePlan>[0], user.id)
  const PLAN_RANK: Record<PlanType, number> = { free: 0, pro: 1, business: 2, agencia: 3 }
  const TOOL_MINIMUM: Record<string, PlanType> = {
    list_coupons: "pro",
    get_coupon_metrics: "pro",
    create_coupon: "pro",
    publish_to_instagram: "pro",
    link_jumpseller_product: "business",
    list_catalog: "business",
  }
  const minimum = TOOL_MINIMUM[toolName]
  if (minimum && PLAN_RANK[plan] < PLAN_RANK[minimum]) {
    return ok(id, toolError(
      "Esta operación requiere el plan " + PLAN_LIMITS[minimum].label +
      " o superior. Tu plan actual es " + PLAN_LIMITS[plan].label +
      ". Actualiza en /dashboard/cuenta.",
    ))
  }

  switch (toolName) {
    case "get_account":
      return ok(id, await toolGetAccount(user.id, anonDb, chatGPT))
    case "list_coupons":
      return ok(id, await toolListCoupons(user.id, Number(args.offset ?? 0), anonDb, chatGPT))
    case "get_coupon_metrics":
      return ok(id, await toolGetCouponMetrics(user.id, String(args.coupon_id ?? ""), anonDb, chatGPT))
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
  let result: ReturnType<typeof toolOk | typeof toolError>
  switch (toolName) {
    case "create_coupon":
      result = await toolCreateCoupon(user.id, plan, args, anonDb, oauthClient)
      break
    case "publish_to_instagram":
      result = await toolPublishToInstagram(
        user.id, plan, String(args.coupon_id ?? ""), anonDb,
      )
      break
    case "link_jumpseller_product":
      result = await toolLinkJumpsellerProduct(
        user.id, plan,
        String(args.coupon_id ?? ""),
        String(args.product_id ?? ""),
        anonDb,
      )
      break
    default:
      return err(id, -32602, "Herramienta no implementada")
  }

  return ok(id, result)
}

// Redirigir visitas de browser a la guía de integraciones
export function GET() {
  return new Response(null, {
    status: 307,
    headers: { Location: "/integraciones", "Cache-Control": "no-store" },
  })
}
