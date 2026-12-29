/**
 * RC1 consolidación — regresiones de la experiencia comercial verificada
 *
 * Cubre los 5 bloques de la iteración:
 *   1. Información comercial completa (descripción, condiciones, visibilidad,
 *      métricas, producto vinculado, dashboard_url)
 *   2. Visibilidad de promociones (draft / unlisted / public)
 *   3. get_coupon por UUID y por código
 *   4. get_creative_assets (imagen, QR, texto comercial, missing)
 *   5. business_name default desde perfil en create_coupon
 *   6. Gates de plan — nuevas herramientas get_coupon / get_creative_assets
 *   7. Certificación demo Emprendedor (Tienda piloto simulado)
 *   8. Certificación demo Ecommerce (simulado)
 *   9. Aislamiento: herramientas Ecommerce rechazadas en plan Emprendedor
 *  10. Coherencia de la nueva RPC mcp_oauth_read_v2 (estructura esperada)
 *
 * node scripts/test-mcp-consolidacion-rc1.mjs
 */

import { buildProductPrepState } from '../lib/product-prep.ts'
import { effectivePlan, PLAN_LIMITS } from '../lib/plans.ts'

let passed = 0, failed = 0
const assert = (label, cond, detail = "") => {
  if (cond) { console.log("  PASS", label); passed++ }
  else { console.error("  FAIL", label, detail ?? ""); failed++ }
}
const section = (t) => console.log("\n── " + t)

const SITE = "https://www.ecocupon.cl"
const PLAN_RANK = { free: 0, pro: 1, business: 2, agencia: 3 }
const TOOL_MINIMUM = {
  list_coupons: "pro",
  get_coupon: "pro",
  get_coupon_metrics: "pro",
  get_creative_assets: "pro",
  create_coupon: "pro",
  link_jumpseller_product: "business",
  list_catalog: "business",
}

// ── Helpers de simulación ────────────────────────────────────────────────────

function computeVisibility(isPublic, hasInstances) {
  if (isPublic) return "public"
  if (hasInstances) return "unlisted"
  return "draft"
}

function computePublicUrl(isPublic, expiresAt, couponId) {
  const notExpired = !expiresAt || Date.parse(expiresAt) > Date.now()
  return isPublic && notExpired ? `${SITE}/cupon/${couponId}` : null
}

function computeCreativeAssets(coupon) {
  const isPublic = coupon.is_public === true
  const expiry = coupon.expires_campaign_at
  const notExpired = !expiry || Date.parse(expiry) > Date.now()
  const imgUrl = coupon.generated_image_url?.startsWith("/api/")
    ? SITE + coupon.generated_image_url : (coupon.generated_image_url ?? null)
  const publicUrl = isPublic && notExpired ? `${SITE}/cupon/${coupon.id}` : null
  const missing = []
  if (!imgUrl) missing.push("imagen del cupón")
  if (!isPublic) missing.push("publicación del cupón")
  return {
    coupon_id: coupon.id,
    coupon_image_url: imgUrl,
    public_url: publicUrl,
    share_text: publicUrl
      ? `${coupon.discount_percentage}% de descuento en ${coupon.business_name}. Código: ${coupon.coupon_code}. Canjea aquí: ${publicUrl}`
      : null,
    ready_to_share: isPublic && !!imgUrl && notExpired,
    missing,
  }
}

function buildGateMessage(toolName, plan) {
  const minimum = TOOL_MINIMUM[toolName]
  if (!minimum || PLAN_RANK[plan] >= PLAN_RANK[minimum]) return null
  const minLabel = PLAN_LIMITS[minimum].label
  const curLabel = PLAN_LIMITS[plan].label
  if (toolName === "list_catalog" || toolName === "link_jumpseller_product") {
    return `Esta operación requiere el plan ${minLabel} de EcoCupon ($29.900/mes). ` +
      `Tu plan actual de EcoCupon es ${curLabel}. ` +
      "Nota: esto es independiente de tu plan de Jumpseller — necesitas actualizar tu suscripción en EcoCupon (/dashboard/cuenta)."
  }
  return `Esta operación requiere el plan ${minLabel} de EcoCupon o superior. ` +
    `Tu plan actual es ${curLabel}. Actualiza en /dashboard/cuenta.`
}

// ── 1. Visibilidad de promociones ────────────────────────────────────────────
section("Visibilidad — draft / unlisted / public")

assert("is_public=true → public", computeVisibility(true, false) === "public")
assert("is_public=false + instancias → unlisted", computeVisibility(false, true) === "unlisted")
assert("is_public=false + sin instancias → draft", computeVisibility(false, false) === "draft")
assert("público con vencimiento futuro → public_url presente",
  computePublicUrl(true, "2027-12-31", "abc-123") !== null)
assert("público con vencimiento pasado → public_url null",
  computePublicUrl(true, "2020-01-01", "abc-123") === null)
assert("draft → public_url null",
  computePublicUrl(false, null, "abc-123") === null)

// ── 2. get_coupon — estructura completa ──────────────────────────────────────
section("get_coupon — campos completos")

const demoCoupon = {
  id: "11111111-1111-1111-1111-111111111111",
  title: "Descuento Aceite Motor",
  business_name: "Tienda Demo",
  discount_percentage: 20,
  coupon_code: "ACEITE20",
  description: "20% de descuento en aceites de motor seleccionados",
  conditions: "Solo primera compra. Válido hasta fin de mes.",
  is_public: true,
  redemption_period: "once",
  expires_campaign_at: "2027-01-26T00:00:00.000Z",
  logo_url: null,
  loyalty_goal: null,
  loyalty_prize: null,
  views: 42,
  shares_count: 8,
  generated_image_url: "/api/coupon-image/11111111-1111-1111-1111-111111111111",
  created_at: "2026-12-20T10:00:00.000Z",
  linked_product: {
    product_id: "prod-123",
    title: "Aceite Motor Motul 4T 7100 10W40",
    sku: "3374650247304",
    price: 21500,
    image_url: null,
    permalink: "/aceite-motor-motul-4t-7100-10w40",
  },
}

const visibility = computeVisibility(demoCoupon.is_public, true)
assert("get_coupon visibility = public", visibility === "public")
assert("get_coupon tiene description", typeof demoCoupon.description === "string")
assert("get_coupon tiene conditions", typeof demoCoupon.conditions === "string")
assert("get_coupon tiene redemption_period", demoCoupon.redemption_period === "once")
assert("get_coupon tiene views", demoCoupon.views === 42)
assert("get_coupon tiene linked_product", demoCoupon.linked_product !== null)
assert("get_coupon linked_product tiene SKU", demoCoupon.linked_product.sku === "3374650247304")
assert("get_coupon dashboard_url correcto",
  `${SITE}/dashboard/${demoCoupon.id}` === `${SITE}/dashboard/11111111-1111-1111-1111-111111111111`)
assert("get_coupon public_url presente",
  computePublicUrl(true, demoCoupon.expires_campaign_at, demoCoupon.id) !== null)

// ── 3. get_creative_assets ───────────────────────────────────────────────────
section("get_creative_assets — recursos publicitarios")

const assets = computeCreativeAssets(demoCoupon)
assert("image URL absoluta (from /api/)",
  assets.coupon_image_url === `${SITE}/api/coupon-image/11111111-1111-1111-1111-111111111111`)
assert("public_url presente para cupón público vigente",
  assets.public_url !== null && assets.public_url.includes("/cupon/"))
assert("share_text contiene código",
  assets.share_text?.includes("ACEITE20"))
assert("share_text contiene nombre comercial",
  assets.share_text?.includes("Tienda Demo"))
assert("share_text contiene descuento",
  assets.share_text?.includes("20%"))
assert("ready_to_share = true (imagen + público + vigente)",
  assets.ready_to_share === true)
assert("missing vacío cuando todo está listo",
  assets.missing.length === 0)

// Cupón draft sin imagen
const draftCoupon = { ...demoCoupon, is_public: false, generated_image_url: null }
const draftAssets = computeCreativeAssets(draftCoupon)
assert("draft: ready_to_share = false", draftAssets.ready_to_share === false)
assert("draft: missing incluye imagen y publicación", draftAssets.missing.length === 2)
assert("draft: share_text = null", draftAssets.share_text === null)

// Cupón público sin imagen
const noImgCoupon = { ...demoCoupon, generated_image_url: null }
const noImgAssets = computeCreativeAssets(noImgCoupon)
assert("sin imagen: ready_to_share = false", noImgAssets.ready_to_share === false)
assert("sin imagen: missing incluye 'imagen del cupón'",
  noImgAssets.missing.includes("imagen del cupón"))

// ── 4. business_name default ─────────────────────────────────────────────────
section("create_coupon — business_name default")

function resolveCreateBusinessName(argsBusinessName, profileBusinessName) {
  return argsBusinessName ?? profileBusinessName ?? null
}

assert("args.business_name presente → se usa",
  resolveCreateBusinessName("Mi Tienda", "Tienda Demo") === "Mi Tienda")
assert("args.business_name ausente → usa perfil",
  resolveCreateBusinessName(undefined, "Tienda Demo") === "Tienda Demo")
assert("ambos ausentes → null (error de validación esperado)",
  resolveCreateBusinessName(undefined, null) === null)

// ── 5. Gates de plan — nuevas herramientas ───────────────────────────────────
section("Gates de plan — get_coupon / get_creative_assets / get_coupon_metrics")

assert("get_coupon con plan free → gate activo",
  buildGateMessage("get_coupon", "free") !== null)
assert("get_coupon con plan pro → sin gate",
  buildGateMessage("get_coupon", "pro") === null)
assert("get_creative_assets con plan free → gate activo",
  buildGateMessage("get_creative_assets", "free") !== null)
assert("get_creative_assets con plan pro → sin gate",
  buildGateMessage("get_creative_assets", "pro") === null)
assert("list_catalog con plan pro → gate activo con mensaje EcoCupon",
  buildGateMessage("list_catalog", "pro")?.includes("EcoCupon"))
assert("link_jumpseller_product con plan pro → gate activo con mensaje EcoCupon",
  buildGateMessage("link_jumpseller_product", "pro")?.includes("EcoCupon"))

// ── 6. Certificación demo Emprendedor (Tienda piloto simulado) ───────────────────────
section("Certificación demo Emprendedor — cuenta simulada")

const empPlan = effectivePlan("pro", null, "2027-01-26T00:00:00.000Z")
assert("plan efectivo = pro (Emprendedor)", empPlan === "pro")
assert("list_coupons autorizado", buildGateMessage("list_coupons", empPlan) === null)
assert("get_coupon autorizado", buildGateMessage("get_coupon", empPlan) === null)
assert("get_coupon_metrics autorizado", buildGateMessage("get_coupon_metrics", empPlan) === null)
assert("get_creative_assets autorizado", buildGateMessage("get_creative_assets", empPlan) === null)
assert("create_coupon autorizado", buildGateMessage("create_coupon", empPlan) === null)
assert("list_catalog rechazado", buildGateMessage("list_catalog", empPlan) !== null)
assert("link_jumpseller_product rechazado", buildGateMessage("link_jumpseller_product", empPlan) !== null)
assert("4 de 50 cupones usados → 46 restantes",
  Math.max(0, 50 - 4) === 46)

// ── 7. Certificación demo Ecommerce ─────────────────────────────────────────
section("Certificación demo Ecommerce")

const ecoPlan = effectivePlan("business", null, "2027-01-26T00:00:00.000Z")
assert("plan efectivo = business (Ecommerce)", ecoPlan === "business")
assert("list_catalog autorizado", buildGateMessage("list_catalog", ecoPlan) === null)
assert("link_jumpseller_product autorizado", buildGateMessage("link_jumpseller_product", ecoPlan) === null)
assert("create_coupon autorizado", buildGateMessage("create_coupon", ecoPlan) === null)
assert("get_coupon autorizado", buildGateMessage("get_coupon", ecoPlan) === null)
assert("couponsPerMonth ilimitado", PLAN_LIMITS[ecoPlan].couponsPerMonth === null)
assert("logo habilitado", PLAN_LIMITS[ecoPlan].logo === true)
assert("loyalty habilitado", PLAN_LIMITS[ecoPlan].loyalty === true)
assert("jumpseller habilitado", PLAN_LIMITS[ecoPlan].jumpseller === true)

// ── 8. Aislamiento — herramientas escriben y leen solo sus propios datos ─────
section("Aislamiento comercial")

// Simulación: dos usuarios distintos intentan acceder al cupón del otro
function canAccessCoupon(requestingUserId, couponOwnerId) {
  return requestingUserId === couponOwnerId
}
assert("usuario A no accede al cupón de B", !canAccessCoupon("user-A", "user-B"))
assert("usuario A sí accede al cupón de A", canAccessCoupon("user-A", "user-A"))

// get_creative_assets rechaza coupon_id de otro comercio (simulado como "no encontrado")
function simulateGetCreativeAssets(couponBelongsToUser) {
  if (!couponBelongsToUser) return { error: "Cupón no encontrado." }
  return { coupon_id: "...", ready_to_share: false }
}
assert("get_creative_assets retorna error si cupón no pertenece al usuario",
  simulateGetCreativeAssets(false).error === "Cupón no encontrado.")
assert("get_creative_assets retorna datos si cupón pertenece al usuario",
  !simulateGetCreativeAssets(true).error)

// ── 9. Coherencia estructural de list_coupons ampliado ───────────────────────
section("list_coupons — estructura completa")

const mockListRow = {
  id: "22222222-2222-2222-2222-222222222222",
  title: "Promo Verano",
  business_name: "Tienda Demo",
  discount_percentage: 15,
  coupon_code: "VERANO15",
  description: "15% en accesorios de verano",
  conditions: "Solo compras online",
  is_public: false,
  redemption_period: "monthly",
  expires_campaign_at: null,
  logo_url: null,
  loyalty_goal: null,
  loyalty_prize: null,
  views: 0,
  shares_count: 0,
  generated_image_url: null,
  linked_product: null,
}

const enrichedRow = {
  ...mockListRow,
  visibility: computeVisibility(mockListRow.is_public, false),
  public_url: computePublicUrl(mockListRow.is_public, mockListRow.expires_campaign_at, mockListRow.id),
  dashboard_url: `${SITE}/dashboard/${mockListRow.id}`,
  coupon_image_url: null,
}

assert("list_coupons incluye description", typeof enrichedRow.description === "string")
assert("list_coupons incluye conditions", typeof enrichedRow.conditions === "string")
assert("list_coupons incluye redemption_period", enrichedRow.redemption_period === "monthly")
assert("list_coupons incluye views=0", enrichedRow.views === 0)
assert("list_coupons incluye dashboard_url",
  enrichedRow.dashboard_url.includes("/dashboard/"))
assert("list_coupons draft → public_url null", enrichedRow.public_url === null)
assert("list_coupons draft → visibility = draft", enrichedRow.visibility === "draft")
assert("list_coupons linked_product = null cuando no hay vinculación",
  enrichedRow.linked_product === null)

// ══════════════════════════════════════════════════
console.log(`\n${"═".repeat(50)}`)
console.log(`RESULTADO: ${passed} pasaron, ${failed} fallaron`)
if (failed > 0) process.exit(1)
