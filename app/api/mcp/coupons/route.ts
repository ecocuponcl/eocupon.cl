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
 *   - Las operaciones delegadas requieren autorización del cliente y propiedad del recurso.
 *   - Cada herramienta declara su plan mínimo en la descripción para que el
 *     agente pueda informar al usuario antes de intentar.
 */

import { createClient as createAnonClient } from "@supabase/supabase-js"
import { createAdminClient } from "@/lib/supabase/admin"
import {

  limitsFor,
  trialDaysLeft,
  PLAN_LIMITS,
  type PlanType,
} from "@/lib/plans"
import { readEffectivePlan } from "@/lib/plan-gate"
import { recordAuthorizedAction } from "@/lib/agent-access"
import { toolPermissions } from "@/lib/agent-permissions"
import { publish } from "@/lib/connect/service"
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
    annotations: { readOnlyHint: true, destructiveHint: false },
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
    annotations: { readOnlyHint: true, destructiveHint: false },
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
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
  {
    name: "create_coupon",
    description:
      "Crea un cupón de descuento. Respeta los límites del plan (3/mes Gratis, " +
      "50/mes Pro, ilimitado Business). Los campos logo_url y loyalty_goal solo " +
      "están disponibles en Pro o Business; en Gratis serán rechazados.",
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
          description: "URL del logo en Supabase Storage. Solo Pro/Business.",
        },
        loyalty_goal: {
          type: "integer",
          minimum: 2,
          maximum: 30,
          description: "Sellos para completar tarjeta de premios. Solo Pro/Business.",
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
    annotations: { readOnlyHint: false, destructiveHint: false },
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
    annotations: { readOnlyHint: false, destructiveHint: false },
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
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
]

// ---------------------------------------------------------------------------
// Implementación de cada herramienta
// ---------------------------------------------------------------------------

async function toolGetAccount(
  userId: string,
  plan: PlanType,
  merchantDb: NonNullable<ReturnType<typeof createAdminClient>>,
) {
  const { data: profile, error: profileError } = await merchantDb
    .from("profiles")
    .select("plan_type, trial_ends_at, plan_ends_at, email, business_name")
    .eq("id", userId)
    .single()

  if (profileError || !profile) return toolError("Cuenta no disponible")
  const storedPlan = profile?.plan_type ?? "free"
  const trialLeft = trialDaysLeft(profile?.trial_ends_at)
  const limits = limitsFor(plan)

  // Leer integraciones del usuario (con admin client para bypassear RLS de connect)
  const admin = createAdminClient()
  let integrations: Record<string, { connected: boolean; label?: string; available: boolean }> = {
    publora: {connected:false, available:false},
    instagram: { connected: false, available: false },
    jumpseller: { connected: false, available: false },
    omnisend: { connected: false, available: true },
  }
  if (admin) {
    const { data: accounts, error:accountsError } = await admin
      .from("connect_accounts")
      .select("provider, label, synced_at, issue")
      .eq("owner_id", userId)
    if (accountsError) return toolError("Integraciones no disponibles")
    for (const a of accounts ?? []) {
      const p = a.provider as keyof typeof integrations
      integrations[p] = {
        connected: true,
        label: a.label ?? undefined,
        available: integrations[p]?.available ?? true,
      }
    }
  }

  // Marcar disponibilidad según plan
  integrations.publora.available = limits.publishing && ready("publora")
  integrations.instagram.available =
    limits.instagram && ready("instagram")
  integrations.jumpseller.available = limits.jumpseller && ready("jumpseller")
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
      instagram: limits.instagram,
      jumpseller: limits.jumpseller,
      omnisend: true,
    },
    integrations,
    plan_labels: Object.fromEntries(
      Object.entries(PLAN_LIMITS).map(([k, v]) => [k, v.label]),
    ),
  })
}

async function toolListCoupons(userId: string, offset: number, merchantDb: NonNullable<ReturnType<typeof createAdminClient>>) {
  const fields = "id,title,business_name,discount_percentage,coupon_code,is_public,expires_campaign_at"
  const start = Math.max(0, offset)
  const { data, error } = await merchantDb
    .from("coupons")
    .select(fields)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id")
    .range(start, start + 24)
  if (error) return toolError("No se pudieron leer los cupones.")
  return toolOk(data)
}

async function toolGetCouponMetrics(userId: string, couponId: string, merchantDb: NonNullable<ReturnType<typeof createAdminClient>>) {
  if (!UUID_RE.test(couponId)) return toolError("coupon_id inválido.")
  const { data, error } = await merchantDb
    .from("coupons")
    .select("id,views,shares_count")
    .eq("user_id", userId)
    .eq("id", couponId)
    .maybeSingle()
  if (error || !data) return toolError("Cupón no encontrado.")
  const admin = createAdminClient()
  if (!admin) return toolError("Servicio no disponible.")
  const { count,error:countError } = await admin
    .from("redemptions")
    .select("id,coupon_instances!inner(coupon_id)", { count: "exact", head: true })
    .eq("coupon_instances.coupon_id", couponId)
  if (countError || count===null) return toolError("Métricas no disponibles.")
  return toolOk({ ...data, redemptions: count })
}

async function toolCreateCoupon(
  userId: string,
  plan: PlanType,
  args: Record<string, unknown>,
  merchantDb: NonNullable<ReturnType<typeof createAdminClient>>,
) {
  const { title, business_name, discount_percentage, coupon_code,
    description, is_public, redemption_period, expires_campaign_at,
    logo_url, loyalty_goal, loyalty_prize } = args

  // Validación básica
  if (typeof title !== "string" || !title.trim() || title.length > 100)
    return toolError("El campo title es obligatorio y tiene máximo 100 caracteres.")
  if (typeof business_name !== "string" || !business_name.trim() || business_name.length > 100)
    return toolError("El campo business_name es obligatorio y tiene máximo 100 caracteres.")
  if (description!==undefined && (typeof description!=="string" || description.length>500) ||
      is_public!==undefined && typeof is_public!=="boolean" ||
      redemption_period!==undefined && !["once","daily","weekly","monthly","unlimited"].includes(String(redemption_period)) ||
      expires_campaign_at!=null && (typeof expires_campaign_at!=="string" || !(Date.parse(expires_campaign_at)>Date.now())) ||
      loyalty_goal!=null && (typeof loyalty_goal!=="number" || !Number.isInteger(loyalty_goal) || loyalty_goal<2 || loyalty_goal>30) ||
      loyalty_prize!=null && (typeof loyalty_prize!=="string" || loyalty_prize.length>200) ||
      logo_url!=null && (typeof logo_url!=="string" || !logo_url.startsWith(process.env.NEXT_PUBLIC_SUPABASE_URL+"/storage/v1/object/public/logos/"+userId+"/")))
    return toolError("Condiciones del cupón inválidas")
  if (!Number.isInteger(discount_percentage) ||
      (discount_percentage as number) < 1 || (discount_percentage as number) > 100)
    return toolError("discount_percentage debe ser un entero entre 1 y 100.")
  if (typeof coupon_code !== "string" || !/^[A-Z0-9_-]{3,32}$/.test(coupon_code))
    return toolError("coupon_code solo admite mayúsculas, números, guión y guión bajo (3–32 caracteres).")

  const limits = limitsFor(plan)

  // Gate de plan: logo
  if (logo_url !== undefined && logo_url !== null && !limits.logo)
    return toolError("El logo personalizado requiere plan Pro o Business. Tu plan actual es Gratis.")

  // Gate de plan: loyalty
  if ((loyalty_goal !== undefined && loyalty_goal !== null) && !limits.loyalty)
    return toolError("La tarjeta de premios requiere plan Pro o Business. Tu plan actual es Gratis.")

  const fields = "id,title,business_name,discount_percentage,coupon_code,is_public,expires_campaign_at"
  const payload = {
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
  }
  const previous=async()=>{
    const row=await merchantDb.from("coupons").select(Object.keys(payload).join(",")+",id")
      .eq("user_id",userId).eq("coupon_code",coupon_code).maybeSingle()
    if(row.error || !row.data) return null
    const stored=row.data as unknown as Record<string,unknown>
    return Object.entries(payload).every(([k,v])=>stored[k]===v ||
      (k==="expires_campaign_at" && typeof v==="string" && Date.parse(String(stored[k]))===Date.parse(v))) ?
      toolOk(Object.fromEntries(fields.split(",").map(k=>[k,stored[k]]))) : null
  }
  const replay=await previous()
  if(replay) return replay
  const {data,error}=await merchantDb.from("coupons").insert(payload).select(fields).single()

  if (error) {
    // El trigger de DB también bloquea loyalty y logo; devolvemos el mensaje de Postgres
    if (error.code === "check_violation" || error.code === "23514")
      return toolError(error.message)
    if (error.code === "23505")
      return await previous() ?? toolError("Ya existe un cupón con ese código para este comercio.")
    return toolError("No se pudo crear el cupón.")
  }
  return toolOk(data)
}

async function toolPublishToInstagram(
  userId: string,
  plan: PlanType,
  couponId: string,
  merchantDb: NonNullable<ReturnType<typeof createAdminClient>>,
) {
  if (plan === "free")
    return toolError(
      "Publicar en Instagram requiere plan Pro o Business. " +
      "Tu plan actual es Gratis. Actualiza en /dashboard/cuenta.",
    )
  if (!UUID_RE.test(couponId)) return toolError("coupon_id inválido.")
  if (!ready("instagram"))
    return toolError("La integración de Instagram no está configurada en este servidor.")

  const admin = createAdminClient()
  if (!admin) return toolError("Servicio no disponible.")

  // Verificar que el cupón pertenece al usuario
  const { data: coupon } = await merchantDb
    .from("coupons")
    .select("id,title,coupon_code,business_name,discount_percentage,expires_campaign_at")
    .eq("is_public",true)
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
  merchantDb: NonNullable<ReturnType<typeof createAdminClient>>,
) {
  if (!limitsFor(plan).jumpseller)
    return toolError(
      "Vincular productos de Jumpseller requiere plan Business. " +
      `Tu plan actual es ${PLAN_LIMITS[plan].label}. Actualiza en /dashboard/cuenta.`,
    )
  if (!UUID_RE.test(couponId)) return toolError("coupon_id inválido.")
  if (!UUID_RE.test(productId)) return toolError("product_id inválido.")
  if (!ready("jumpseller"))
    return toolError("La integración de Jumpseller no está configurada en este servidor.")

  const admin = createAdminClient()
  if (!admin) return toolError("Servicio no disponible.")

  // Verificar cupón pertenece al usuario
  const { data: coupon } = await merchantDb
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
  if (error) return toolError("No se pudo vincular el producto.")

  return toolOk({ ok: true, coupon_id: couponId, product_id: productId })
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

  const origin=req.headers.get("origin")
  if (origin && origin!==new URL(req.url).origin && origin!==process.env.NEXT_PUBLIC_SITE_URL) return new Response(null,{status:403})
  const msg = await req.json().catch(() => null)
  const id = msg?.id ?? null

  if (msg?.jsonrpc !== "2.0" || typeof msg.method !== "string")
    return err(id, -32600, "Invalid request")
  if (id === null) return new Response(null, { status: 202 })
  if (typeof id !== "string" && !Number.isSafeInteger(id))
    return err(id, -32600, "Invalid ID")

  // Handshake
  if (msg.method === "initialize")
    return ok(id, {
      protocolVersion: versions.includes(msg.params?.protocolVersion)
        ? msg.params.protocolVersion
        : versions[0],
      serverInfo: { name: "ecocupon-private", version: "2.0.0" },
      capabilities: { tools: {} },
    })
  if (msg.method === "ping") return ok(id, {})
  if (msg.method === "tools/list") return ok(id, { tools })
  if (msg.method !== "tools/call") return err(id, -32601, "Method not found")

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
  const authClient = createAnonClient(
    SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { headers: { Authorization: auth } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  )

  const { data: { user } } = await authClient.auth.getUser(token)
  if (!user)
    return unauthorized("Token inválido o sesión expirada. El agente debe reautenticarse.")

  // ── Fin de autenticación ─────────────────────────────────────────────────

  const merchantDb = createAdminClient()
  if (!merchantDb) return err(id,-32603,"Servicio no disponible")
  const toolName: string = msg.params?.name
  const args: Record<string, unknown> = msg.params?.arguments ?? {}

  const tool = tools.find((t) => t.name === toolName)
  if (!tool) return err(id, -32602, `Herramienta desconocida: ${toolName}`)

  if (typeof args!=="object" || Array.isArray(args) || Object.keys(args).some(key=>!Object.hasOwn(tool.inputSchema.properties??{},key)))
    return err(id,-32602,"Argumentos inválidos")
  if (!(await recordAuthorizedAction(token,user.id,toolPermissions[toolName],toolName)))
    return ok(id,toolError("El comercio no ha autorizado esta operación."))
  const plan=await readEffectivePlan(merchantDb,user.id).catch(()=>null)
  if (!plan) return err(id,-32603,"No pudimos consultar el plan")
  if (args.offset!==undefined && (!Number.isSafeInteger(args.offset) || Number(args.offset)<0 || Number(args.offset)>100000))
    return err(id,-32602,"Desplazamiento inválido")
  let result: ReturnType<typeof toolOk> | ReturnType<typeof toolError>
  switch (toolName) {
    case "get_account":
      result = await toolGetAccount(user.id, plan, merchantDb)
      break
    case "list_coupons":
      result = await toolListCoupons(user.id, Number(args.offset ?? 0), merchantDb)
      break
    case "get_coupon_metrics":
      result = await toolGetCouponMetrics(user.id, String(args.coupon_id ?? ""), merchantDb)
      break
    case "create_coupon":
      result = await toolCreateCoupon(user.id, plan, args, merchantDb)
      break
    case "publish_to_instagram":
      result = await toolPublishToInstagram(
        user.id, plan, String(args.coupon_id ?? ""), merchantDb,
      )
      break
    case "link_jumpseller_product":
      result = await toolLinkJumpsellerProduct(
        user.id, plan,
        String(args.coupon_id ?? ""),
        String(args.product_id ?? ""),
        merchantDb,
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
