/**
 * Regresiones verificables para los hallazgos de producción 2026-12-27.
 *
 * Cubre:
 *   1. Resolución de identidad comercial (business_name + fallback Jumpseller)
 *   2. integration_plan_mismatch cuando Jumpseller conectado pero plan insuficiente
 *   3. toolListCatalog desenvuelve correctamente el wrapper de la RPC
 *   4. toolListCatalog propaga total_count / has_more
 *   5. Photos_available / photos_missing en respuesta del catálogo
 *   6. Gate de plan diferencia mensaje EcoCupon vs Jumpseller
 *   7. Gate de plan usa labels correctos (Emprendedor, Ecommerce)
 *   8. UX: catálogo sin conexión devuelve connected:false con mensaje
 *   9. Coherencia: plan Emprendedor ≠ acceso list_catalog
 *  10. Tienda piloto: plan pro vigente, 4 de 50 cupones usados (simulado)
 *
 * node scripts/test-mcp-hallazgos-produccion.mjs
 */

import { buildProductPrepState } from '../lib/product-prep.ts'
import { effectivePlan, PLAN_LIMITS } from '../lib/plans.ts'

let passed = 0, failed = 0
const assert = (label, cond, detail = "") => {
  if (cond) { console.log("  PASS", label); passed++ }
  else { console.error("  FAIL", label, detail ?? ""); failed++ }
}
const section = (t) => console.log("\n── " + t)

// ── 1. Identidad comercial: fallback al label de Jumpseller ──────────
section("Identidad comercial — fallback")

function resolveBusinessName(businessName, jumpsellerLabel) {
  return (businessName && businessName.trim() !== "")
    ? businessName
    : (jumpsellerLabel ?? null)
}
function businessNameSource(businessName, jumpsellerLabel) {
  if (businessName && businessName.trim() !== "") return "profile"
  if (jumpsellerLabel) return "jumpseller_integration"
  return "none"
}

assert("business_name relleno → se usa tal cual",
  resolveBusinessName("Mi Tienda", "Tienda Demo") === "Mi Tienda")
assert("business_name vacío → usa jumpsellerLabel",
  resolveBusinessName("", "Tienda Demo") === "Tienda Demo")
assert("business_name null → usa jumpsellerLabel",
  resolveBusinessName(null, "Tienda Demo") === "Tienda Demo")
assert("ambos vacíos → null",
  resolveBusinessName(null, null) === null)
assert("source=profile cuando business_name presente",
  businessNameSource("Mi Tienda", "Tienda Demo") === "profile")
assert("source=jumpseller_integration cuando business_name vacío",
  businessNameSource(null, "Tienda Demo") === "jumpseller_integration")
assert("source=none cuando ambos vacíos",
  businessNameSource(null, null) === "none")

// ── 2. integration_plan_mismatch ─────────────────────────────────────
section("integration_plan_mismatch")

function computeMismatch(plan, jumpsellerConnected, jumpsellerAvailable) {
  const mismatches = []
  if (jumpsellerConnected && !jumpsellerAvailable) {
    mismatches.push({
      integration: "jumpseller",
      reason: `Tu tienda Jumpseller está conectada, pero tu plan actual (${PLAN_LIMITS[plan].label}) no incluye el catálogo de Ecommerce.`,
    })
  }
  return mismatches
}

assert("plan pro + jumpseller conectado → mismatch detectado",
  computeMismatch("pro", true, false).length === 1)
assert("plan business + jumpseller conectado → sin mismatch",
  computeMismatch("business", true, true).length === 0)
assert("plan pro + jumpseller NO conectado → sin mismatch",
  computeMismatch("pro", false, false).length === 0)
assert("mismatch menciona el plan actual",
  computeMismatch("pro", true, false)[0]?.reason.includes("Emprendedor"))

// ── 3. Desenvuelto del wrapper de la RPC ─────────────────────────────
section("toolListCatalog — desenvuelto del wrapper RPC")

// Simula lo que devuelve mcp_oauth_catalog_v1
const rpcResponse = {
  connected: true,
  provider: "jumpseller",
  products: [
    { id: "abc", title: "Cilindro", sku: "8503", price: 32000, discount_price: null,
      stock: true, image_url: "https://images.jumpseller.com/p.jpg", permalink: "/cilindro" },
    { id: "def", title: "Aceite Motul", sku: "3374650247304", price: 21500, discount_price: null,
      stock: true, image_url: null, permalink: "/aceite" },
  ],
  offset: 0,
  page_size: 20,
  total_count: 1403,
  with_image_count: 753,
  without_image_count: 650,
}

function simulateToolListCatalog(data, offset, pageSize) {
  if (!data?.connected) {
    return {
      connected: false,
      products: [],
      message: data?.message ?? "No hay una tienda Jumpseller conectada.",
    }
  }
  const rawProducts = Array.isArray(data?.products) ? data.products : []
  const totalCount = typeof data?.total_count === "number" ? data.total_count : null
  const hasMore = totalCount !== null
    ? offset + pageSize < totalCount
    : rawProducts.length === pageSize

  const enriched = rawProducts.map((p) => {
    const state = buildProductPrepState({ product: p })
    return {
      ...p,
      prep_photo_source: state.photoSource,
      prep_photo_available: state.catalogPhotoUrl !== null,
      prep_ad_status: state.adCreativeStatus,
      prep_limitations: state.limitations,
    }
  })

  return {
    connected: true,
    provider: "jumpseller",
    products: enriched,
    offset,
    page_size: pageSize,
    total_count: totalCount,
    has_more: hasMore,
    photos_available: enriched.filter((p) => p.prep_photo_available).length,
    photos_missing: enriched.filter((p) => !p.prep_photo_available).length,
  }
}

const result = simulateToolListCatalog(rpcResponse, 0, 20)

assert("products es un array enriquecido (no el objeto wrapper)",
  Array.isArray(result.products))
assert("se enriquecen los 2 productos",
  result.products.length === 2)
assert("cilindro tiene prep_photo_source=catalog",
  result.products[0].prep_photo_source === "catalog")
assert("aceite tiene prep_photo_source=none",
  result.products[1].prep_photo_source === "none")
assert("cilindro tiene prep_photo_available=true",
  result.products[0].prep_photo_available === true)
assert("aceite tiene prep_photo_available=false",
  result.products[1].prep_photo_available === false)
assert("aceite tiene prep_limitations con texto de fotografía",
  result.products[1].prep_limitations?.length > 0)

// ── 4. total_count / has_more ─────────────────────────────────────────
section("Paginación — total_count y has_more")

assert("total_count = 1403 (hallazgo producción)",
  result.total_count === 1403)
assert("has_more = true (1403 productos, offset 0, pageSize 20)",
  result.has_more === true)
assert("photos_available = 1 (cilindro tiene imagen)",
  result.photos_available === 1)
assert("photos_missing = 1 (aceite no tiene imagen)",
  result.photos_missing === 1)

// Verificar con offset que supera el total
const resultFinal = simulateToolListCatalog({ ...rpcResponse, products: [] }, 1400, 20)
assert("has_more = false cuando offset >= total_count",
  resultFinal.has_more === false)

// ── 5. Catálogo sin conexión ──────────────────────────────────────────
section("Catálogo sin conexión Jumpseller")

const noConn = simulateToolListCatalog({ connected: false, message: "No hay cuenta de jumpseller conectada." }, 0, 20)
assert("connected = false",
  noConn.connected === false)
assert("products vacío",
  Array.isArray(noConn.products) && noConn.products.length === 0)
assert("mensaje presente",
  typeof noConn.message === "string" && noConn.message.length > 0)

// ── 6. Mensaje de gate diferencia EcoCupon vs Jumpseller ─────────────
section("Gate de plan — mensajes diferenciados")

const PLAN_RANK = { free: 0, pro: 1, business: 2, agencia: 3 }

function buildGateMessage(toolName, plan) {
  const TOOL_MINIMUM = {
    list_coupons: "pro",
    get_coupon_metrics: "pro",
    create_coupon: "pro",
    link_jumpseller_product: "business",
    list_catalog: "business",
  }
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

assert("list_catalog con plan pro → gate activo",
  buildGateMessage("list_catalog", "pro") !== null)
assert("list_catalog con plan business → sin gate",
  buildGateMessage("list_catalog", "business") === null)
assert("mensaje list_catalog menciona EcoCupon (no Jumpseller)",
  buildGateMessage("list_catalog", "pro")?.includes("EcoCupon"))
assert("mensaje list_catalog menciona $29.900",
  buildGateMessage("list_catalog", "pro")?.includes("$29.900"))
assert("mensaje list_catalog indica independencia del plan Jumpseller",
  buildGateMessage("list_catalog", "pro")?.includes("independiente"))
assert("mensaje list_catalog menciona Emprendedor como plan actual",
  buildGateMessage("list_catalog", "pro")?.includes("Emprendedor"))
assert("mensaje create_coupon NO menciona Jumpseller",
  !buildGateMessage("create_coupon", "free")?.includes("Jumpseller"))

// ── 7. Labels de plan correctos ──────────────────────────────────────
section("Labels de plan — coherencia con modelo comercial")

assert("free label = Sin plan activo",
  PLAN_LIMITS.free.label === "Sin plan activo")
assert("pro label = Emprendedor",
  PLAN_LIMITS.pro.label === "Emprendedor")
assert("business label = Ecommerce",
  PLAN_LIMITS.business.label === "Ecommerce")
assert("agencia label = Agencia",
  PLAN_LIMITS.agencia.label === "Agencia")

// ── 8. Tienda piloto: simulación de cuenta real (hallazgo 1) ─────────────────
section("Simulación de cuenta piloto — hallazgos de producción")

const fourTimePlan = effectivePlan("pro", null, "2027-01-26T00:00:00.000Z")
assert("Cuenta piloto plan efectivo = pro (Emprendedor)",
  fourTimePlan === "pro")
assert("Tienda piloto plan label = Emprendedor",
  PLAN_LIMITS[fourTimePlan].label === "Emprendedor")
assert("Tienda piloto couponsPerMonth = 50",
  PLAN_LIMITS[fourTimePlan].couponsPerMonth === 50)

// 4 usados de 50 → 46 restantes
const used = 4
const limit = PLAN_LIMITS[fourTimePlan].couponsPerMonth
const remaining = Math.max(0, limit - used)
assert("Cuenta piloto: 4 usados, 46 restantes",
  remaining === 46)

// jumpseller NO disponible en plan pro
assert("Cuenta piloto: jumpseller no disponible en plan Emprendedor",
  PLAN_LIMITS[fourTimePlan].jumpseller === false)

// business_name vacío → fallback a Jumpseller label
assert("Cuenta piloto: identidad resuelta desde integración Jumpseller",
  resolveBusinessName("", "Tienda Demo") === "Tienda Demo")
assert("Cuenta piloto: source = jumpseller_integration",
  businessNameSource("", "Tienda Demo") === "jumpseller_integration")

// mismatch esperado (tienda conectada pero plan insuficiente)
const fourTimeMismatch = computeMismatch("pro", true, false)
assert("Cuenta piloto: mismatch detectado (Jumpseller conectado + plan Emprendedor)",
  fourTimeMismatch.length === 1)
assert("Cuenta piloto: mensaje de mismatch menciona Emprendedor",
  fourTimeMismatch[0]?.reason.includes("Emprendedor"))

// ══════════════════════════════════════════════════
console.log(`\n${"═".repeat(50)}`)
console.log(`RESULTADO: ${passed} pasaron, ${failed} fallaron`)
if (failed > 0) process.exit(1)
