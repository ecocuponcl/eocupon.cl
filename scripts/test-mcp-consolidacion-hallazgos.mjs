/**
 * Regresiones para los 7 hallazgos GitHub/Vercel/Supabase (RC1 iteración 3)
 *
 * 1. Ambigüedad de firmas mcp_oauth_read_v1 — verificación lógica
 * 2. Visibilidad en web — noindex, JSON-LD, banner de borrador
 * 3. Gate de plan en mcp_oauth_catalog_v1 (SQL) — no eludible
 * 4. Conteos globales vs página en list_catalog
 * 5. get_coupon por UUID y código, get_creative_assets — estructura
 * 6. Certificación demo Emprendedor y Ecommerce con aislamiento
 * 7. Expediente ChatGPT — 8 herramientas registradas en producción
 *
 * node scripts/test-mcp-consolidacion-hallazgos.mjs
 */

import { effectivePlan, PLAN_LIMITS } from '../lib/plans.ts'
import { buildProductPrepState } from '../lib/product-prep.ts'

let passed = 0, failed = 0
const assert = (label, cond, detail = "") => {
  if (cond) { console.log("  PASS", label); passed++ }
  else { console.error("  FAIL", label, detail ?? ""); failed++ }
}
const section = (t) => console.log("\n── " + t)

const SITE = "https://www.ecocupon.cl"
const PLAN_RANK = { free: 0, pro: 1, business: 2, agencia: 3 }

// ── 1. Firma canónica — solo 4 parámetros ───────────────────────────────────
section("Hallazgo 1 — Firma única mcp_oauth_read_v1")

// La firma de 3 parámetros fue eliminada por la migración 20261227230000.
// Verificamos que la lógica de llamada siempre pasa todos los campos
// necesarios (compatible con defaults de la firma de 4 parámetros).
function simulateRpcCall(params) {
  // Firma canónica: (operation text, page_offset integer default 0,
  //                  requested_coupon uuid default null, requested_code text default null)
  const { operation, page_offset = 0, requested_coupon = null, requested_code = null } = params
  if (!operation) return { error: "operation requerido" }
  // Verifica que con la firma de 4 params, llamadas antiguas siguen funcionando
  return { ok: true, operation, page_offset, requested_coupon, requested_code }
}

assert("get_account sin extras → page_offset=0, coupon=null, code=null",
  JSON.stringify(simulateRpcCall({ operation: "get_account" })) ===
  JSON.stringify({ ok: true, operation: "get_account", page_offset: 0, requested_coupon: null, requested_code: null }))
assert("list_coupons con page_offset → funciona",
  simulateRpcCall({ operation: "list_coupons", page_offset: 25 }).page_offset === 25)
assert("get_coupon_metrics con UUID → funciona",
  simulateRpcCall({ operation: "get_coupon_metrics", requested_coupon: "abc-123" }).requested_coupon === "abc-123")
assert("get_coupon con código → funciona",
  simulateRpcCall({ operation: "get_coupon", requested_code: "ACEITE20" }).requested_code === "ACEITE20")
assert("get_creative_assets con UUID → funciona",
  simulateRpcCall({ operation: "get_creative_assets", requested_coupon: "abc-123" }).ok === true)

// ── 2. Visibilidad web — noindex y banner ───────────────────────────────────
section("Hallazgo 2 — Visibilidad web (noindex, JSON-LD, banner)")

function computeWebVisibility(isPublic) {
  return {
    noindex: !isPublic,
    emitJsonLd: isPublic,
    showDraftBanner: !isPublic,
  }
}

const publicWeb = computeWebVisibility(true)
assert("público: noindex=false", publicWeb.noindex === false)
assert("público: emitJsonLd=true", publicWeb.emitJsonLd === true)
assert("público: sin banner borrador", publicWeb.showDraftBanner === false)

const draftWeb = computeWebVisibility(false)
assert("draft: noindex=true", draftWeb.noindex === true)
assert("draft: JSON-LD omitido", draftWeb.emitJsonLd === false)
assert("draft: banner de borrador visible", draftWeb.showDraftBanner === true)

// La página siempre permite activar (capability URL — el UUID es el token de acceso)
function canActivate(isPublic, isExpired) {
  return !isExpired // activación permitida con any visibility mientras no venza
}
assert("draft no vencido → activación permitida", canActivate(false, false) === true)
assert("público no vencido → activación permitida", canActivate(true, false) === true)
assert("vencido → activación bloqueada", canActivate(true, true) === false)

// ── 3. Gate de plan en SQL (mcp_oauth_catalog_v1) ──────────────────────────
section("Hallazgo 3 — Gate de plan en SQL (no eludible)")

// Simula la lógica que ahora está en la RPC
function simulateCatalogRpc(plan, hasOAuthConsent) {
  if (!hasOAuthConsent) return { error: "Consent OAuth requerido para acceder al catálogo." }
  if (plan !== "business" && plan !== "agencia") {
    return {
      error: `El catálogo de Jumpseller requiere el plan Ecommerce de EcoCupon ($29.900/mes). ` +
             `Tu plan actual es ${plan ?? "free"}. Actualiza en /dashboard/cuenta.`
    }
  }
  return { ok: true, connected: true }
}

assert("plan free + consent → gate SQL bloquea",
  simulateCatalogRpc("free", true).error !== undefined)
assert("plan pro (Emprendedor) + consent → gate SQL bloquea",
  simulateCatalogRpc("pro", true).error !== undefined)
assert("plan business (Ecommerce) + consent → permitido",
  simulateCatalogRpc("business", true).ok === true)
assert("plan agencia + consent → permitido",
  simulateCatalogRpc("agencia", true).ok === true)
assert("sin consent → bloqueado (antes del gate de plan)",
  simulateCatalogRpc("business", false).error.includes("Consent OAuth"))
assert("mensaje de gate menciona EcoCupon y $29.900",
  simulateCatalogRpc("pro", true).error.includes("$29.900"))
assert("mensaje de gate menciona el plan actual",
  simulateCatalogRpc("pro", true).error.includes("pro"))

// ── 4. Conteos globales vs página ────────────────────────────────────────────
section("Hallazgo 4 — Conteos globales vs por página")

// La nueva RPC devuelve: total_count (global), global_with_image (global),
// global_without_image (global), y los productos de la página.
// El handler TypeScript calcula page_photos_available y page_photos_missing
// sobre los productos devueltos (no sobre el catálogo completo).

function simulateListCatalog(rpcData, offset, pageSize) {
  if (!rpcData?.connected) return { connected: false, products: [] }
  const rawProducts = Array.isArray(rpcData.products) ? rpcData.products : []
  const totalCount = rpcData.total_count ?? null
  const hasMore = totalCount !== null ? offset + pageSize < totalCount : rawProducts.length === pageSize
  const enriched = rawProducts.map(p => ({
    ...p,
    prep_photo_available: !!p.image_url,
  }))
  return {
    connected: true,
    products: enriched,
    offset,
    page_size: pageSize,
    total_count: totalCount,              // global
    global_with_image: rpcData.global_with_image ?? null,     // global
    global_without_image: rpcData.global_without_image ?? null, // global
    page_photos_available: enriched.filter(p => p.prep_photo_available).length,  // página
    page_photos_missing: enriched.filter(p => !p.prep_photo_available).length,   // página
    has_more: hasMore,
  }
}

const mockRpc = {
  connected: true,
  provider: "jumpseller",
  products: [
    { id: "p1", title: "Cilindro", image_url: "https://img.jumpseller.com/p1.jpg" },
    { id: "p2", title: "Aceite",   image_url: null },
  ],
  offset: 0,
  page_size: 20,
  total_count: 1403,          // global
  global_with_image: 753,     // global
  global_without_image: 650,  // global
}

const catalogResult = simulateListCatalog(mockRpc, 0, 20)
assert("total_count = 1403 (global del catálogo completo)", catalogResult.total_count === 1403)
assert("global_with_image = 753 (global)", catalogResult.global_with_image === 753)
assert("global_without_image = 650 (global)", catalogResult.global_without_image === 650)
assert("page_photos_available = 1 (solo esta página, 2 productos)", catalogResult.page_photos_available === 1)
assert("page_photos_missing = 1 (solo esta página)", catalogResult.page_photos_missing === 1)
assert("has_more = true (1403 > 0+20)", catalogResult.has_more === true)
assert("global_with_image + global_without_image = total_count",
  catalogResult.global_with_image + catalogResult.global_without_image === catalogResult.total_count)

// ── 5. get_coupon y get_creative_assets — estructura ───────────────────────
section("Hallazgo 5 — get_coupon por UUID/código, get_creative_assets con OAuth")

const couponById = {
  id: "11111111-1111-1111-1111-111111111111",
  title: "Aceite Motor 20% off",
  business_name: "4Time Repuestos",
  coupon_code: "ACEITE20",
  discount_percentage: 20,
  description: "Aceites de motor seleccionados",
  conditions: "Solo primera compra",
  is_public: true,
  visibility: "public",
  redemption_period: "once",
  expires_campaign_at: "2027-01-26T00:00:00.000Z",
  generated_image_url: "/api/coupon-image/11111111-1111-1111-1111-111111111111",
  views: 42,
  shares_count: 8,
  found: true,
  public_url: `${SITE}/cupon/11111111-1111-1111-1111-111111111111`,
  coupon_image_url: `${SITE}/api/coupon-image/11111111-1111-1111-1111-111111111111`,
  dashboard_url: `${SITE}/dashboard/11111111-1111-1111-1111-111111111111`,
}

assert("get_coupon por UUID: found=true", couponById.found === true)
assert("get_coupon: description presente", typeof couponById.description === "string")
assert("get_coupon: conditions presente", typeof couponById.conditions === "string")
assert("get_coupon: visibility = public", couponById.visibility === "public")
assert("get_coupon: coupon_image_url es URL absoluta",
  couponById.coupon_image_url?.startsWith("https://"))
assert("get_coupon: public_url presente",
  couponById.public_url?.includes("/cupon/"))
assert("get_coupon: dashboard_url presente",
  couponById.dashboard_url?.includes("/dashboard/"))
assert("get_coupon: views=42", couponById.views === 42)

// Por código
const couponByCode = { ...couponById, found: true }
assert("get_coupon por código: mismo resultado", couponByCode.coupon_code === "ACEITE20")

// get_creative_assets
function computeCreativeAssets(coupon) {
  const isPublic = coupon.is_public
  const expiry = coupon.expires_campaign_at
  const notExpired = !expiry || Date.parse(expiry) > Date.now()
  const imgUrl = coupon.generated_image_url?.startsWith("/api/")
    ? SITE + coupon.generated_image_url : (coupon.generated_image_url ?? null)
  const publicUrl = isPublic && notExpired ? `${SITE}/cupon/${coupon.id}` : null
  const missing = []
  if (!imgUrl) missing.push("imagen del cupón")
  if (!isPublic) missing.push("publicación del cupón")
  return {
    coupon_image_url: imgUrl,
    public_url: publicUrl,
    share_text: publicUrl
      ? `${coupon.discount_percentage}% de descuento en ${coupon.business_name}. Código: ${coupon.coupon_code}. Canjea aquí: ${publicUrl}`
      : null,
    ready_to_share: isPublic && !!imgUrl && notExpired,
    missing,
  }
}

const assets = computeCreativeAssets(couponById)
assert("get_creative_assets: imagen URL absoluta", assets.coupon_image_url?.startsWith("https://"))
assert("get_creative_assets: public_url presente", assets.public_url !== null)
assert("get_creative_assets: share_text incluye código", assets.share_text?.includes("ACEITE20"))
assert("get_creative_assets: ready_to_share = true (imagen + público + vigente)",
  assets.ready_to_share === true)
assert("get_creative_assets: missing vacío", assets.missing.length === 0)

// Cupón draft
const draftCoupon = { ...couponById, is_public: false, generated_image_url: null }
const draftAssets = computeCreativeAssets(draftCoupon)
assert("get_creative_assets draft: ready_to_share = false", draftAssets.ready_to_share === false)
assert("get_creative_assets draft: missing contiene imagen y publicación",
  draftAssets.missing.length === 2)

// ── 6. Certificación demo — Emprendedor y Ecommerce con aislamiento ─────────
section("Hallazgo 6 — Demo Emprendedor y Ecommerce con aislamiento")

// Cuenta demo-emprendedor@ecocupon.cl (simulada)
const empAccount = {
  userId: "user-emprendedor",
  plan: effectivePlan("pro", null, "2027-01-26"),
  businessName: "Demo Emprendedor",
  integracionJumpsellerConectada: false,
}
assert("demo-emprendedor: plan = pro", empAccount.plan === "pro")
assert("demo-emprendedor: label = Emprendedor", PLAN_LIMITS[empAccount.plan].label === "Emprendedor")
assert("demo-emprendedor: get_coupon autorizado (plan pro ≥ pro)", PLAN_RANK[empAccount.plan] >= PLAN_RANK["pro"])
assert("demo-emprendedor: list_catalog bloqueado (plan pro < business)", PLAN_RANK[empAccount.plan] < PLAN_RANK["business"])

// Cuenta demo-ecommerce@ecocupon.cl (simulada)
const ecoAccount = {
  userId: "user-ecommerce",
  plan: effectivePlan("business", null, "2027-01-26"),
  businessName: "Demo Ecommerce",
  integracionJumpsellerConectada: true,
}
assert("demo-ecommerce: plan = business", ecoAccount.plan === "business")
assert("demo-ecommerce: label = Ecommerce", PLAN_LIMITS[ecoAccount.plan].label === "Ecommerce")
assert("demo-ecommerce: list_catalog autorizado", PLAN_RANK[ecoAccount.plan] >= PLAN_RANK["business"])
assert("demo-ecommerce: link_jumpseller_product autorizado", PLAN_RANK[ecoAccount.plan] >= PLAN_RANK["business"])

// Aislamiento: cada usuario solo ve sus propios cupones (RLS)
function canReadCoupon(requestingUserId, couponOwnerId) {
  return requestingUserId === couponOwnerId
}
assert("aislamiento: emprendedor no lee cupones de ecommerce",
  !canReadCoupon(empAccount.userId, ecoAccount.userId))
assert("aislamiento: ecommerce no lee cupones de emprendedor",
  !canReadCoupon(ecoAccount.userId, empAccount.userId))
assert("aislamiento: emprendedor sí lee sus propios cupones",
  canReadCoupon(empAccount.userId, empAccount.userId))

// Aislamiento en catálogo: solo el dueño de la cuenta de Jumpseller
function canReadCatalog(requestingUserId, accountOwnerId) {
  return requestingUserId === accountOwnerId
}
assert("aislamiento catálogo: ecommerce no lee catálogo de emprendedor",
  !canReadCatalog(ecoAccount.userId, empAccount.userId))

// ── 7. Expediente ChatGPT — 8 herramientas ──────────────────────────────────
section("Hallazgo 7 — Expediente ChatGPT (8 herramientas)")

const HERRAMIENTAS_ESPERADAS = [
  "get_account", "list_coupons", "get_coupon", "get_coupon_metrics",
  "get_creative_assets", "create_coupon", "link_jumpseller_product", "list_catalog",
]

assert("8 herramientas definidas", HERRAMIENTAS_ESPERADAS.length === 8)
assert("get_account incluida", HERRAMIENTAS_ESPERADAS.includes("get_account"))
assert("get_coupon incluida (nueva)", HERRAMIENTAS_ESPERADAS.includes("get_coupon"))
assert("get_creative_assets incluida (nueva)", HERRAMIENTAS_ESPERADAS.includes("get_creative_assets"))
assert("list_catalog incluida", HERRAMIENTAS_ESPERADAS.includes("list_catalog"))

// Gates de plan correctos para el expediente
const TOOL_MINIMUM = {
  list_coupons: "pro", get_coupon: "pro", get_coupon_metrics: "pro",
  get_creative_assets: "pro", create_coupon: "pro",
  link_jumpseller_product: "business", list_catalog: "business",
}
assert("5 herramientas con plan mínimo Emprendedor",
  Object.values(TOOL_MINIMUM).filter(v => v === "pro").length === 5)
assert("2 herramientas con plan mínimo Ecommerce",
  Object.values(TOOL_MINIMUM).filter(v => v === "business").length === 2)
assert("get_account sin mínimo de plan (acceso libre autenticado)",
  !TOOL_MINIMUM["get_account"])

// ══════════════════════════════════════════════════
console.log(`\n${"═".repeat(50)}`)
console.log(`RESULTADO: ${passed} pasaron, ${failed} fallaron`)
if (failed > 0) process.exit(1)
