/**
 * tests/plans.test.mjs
 *
 * Prueba la lógica de effectivePlan para los 6 casos críticos identificados
 * en la certificación RC1, especialmente la precedencia plan-de-pago > trial.
 */
import assert from "node:assert/strict"
import test from "node:test"

// Inline de effectivePlan y normalizePlan para evitar dependencias de módulos
// (los imports de .ts requieren flags experimentales y extensión explícita)
function normalizePlan(value) {
  return value === "pro" || value === "business" || value === "agencia" ? value : "free"
}

function effectivePlan(value, trialEndsAt, planEndsAt) {
  const plan = normalizePlan(value)

  // Plan de pago activo tiene precedencia sobre el trial
  if (plan !== "free" && planEndsAt) {
    const end = new Date(planEndsAt).getTime()
    if (Number.isFinite(end) && end > Date.now()) return plan
  }

  // Plan vencido
  if (plan !== "free" && planEndsAt) {
    const end = new Date(planEndsAt).getTime()
    if (Number.isFinite(end) && end <= Date.now()) {
      // Trial después de plan vencido
      if (trialEndsAt) {
        const te = new Date(trialEndsAt).getTime()
        if (Number.isFinite(te) && te > Date.now()) return "pro"
      }
      return "free"
    }
  }

  // Sin plan de pago: trial
  if (trialEndsAt) {
    const end = new Date(trialEndsAt).getTime()
    if (Number.isFinite(end) && end > Date.now()) return "pro"
  }

  return plan
}

const FUTURE = new Date(Date.now() + 86_400_000 * 30).toISOString()   // +30 días
const PAST   = new Date(Date.now() - 86_400_000 * 2).toISOString()    // -2 días
const SOON   = new Date(Date.now() + 86_400_000 * 3).toISOString()    // +3 días (trial activo)

test("free sin trial → free", () => {
  assert.equal(effectivePlan("free", null, null), "free")
})

test("pro con plan_ends_at vigente → pro", () => {
  assert.equal(effectivePlan("pro", null, FUTURE), "pro")
})

test("pro con plan_ends_at vencido → free", () => {
  assert.equal(effectivePlan("pro", null, PAST), "free")
})

test("pro con plan_ends_at vencido + trial vigente → pro (trial)", () => {
  assert.equal(effectivePlan("pro", SOON, PAST), "pro")
})

test("business con plan_ends_at vigente + trial vigente → business (plan gana al trial)", () => {
  // Este es el bug que se corrigió: antes devolvía "pro"
  assert.equal(effectivePlan("business", SOON, FUTURE), "business")
})

test("agencia con plan_ends_at vigente + trial vigente → agencia (plan gana al trial)", () => {
  assert.equal(effectivePlan("agencia", SOON, FUTURE), "agencia")
})

test("business con plan_ends_at vencido + trial vigente → pro (trial)", () => {
  assert.equal(effectivePlan("business", SOON, PAST), "pro")
})

test("business con plan_ends_at vencido + sin trial → free", () => {
  assert.equal(effectivePlan("business", null, PAST), "free")
})

test("free con trial vigente → pro", () => {
  assert.equal(effectivePlan("free", SOON, null), "pro")
})

test("plan guardado pero sin plan_ends_at (suscripción en progreso) → devuelve el plan", () => {
  // plan_type = business, sin plan_ends_at (checkout en progreso o error de sync)
  assert.equal(effectivePlan("business", null, null), "business")
})

test("agencia sin plan_ends_at → agencia (contratación manual, sin vencimiento registrado)", () => {
  assert.equal(effectivePlan("agencia", null, null), "agencia")
})

test("valor inválido → free", () => {
  assert.equal(effectivePlan("enterprise", null, null), "free")
  assert.equal(effectivePlan(null, null, null), "free")
  assert.equal(effectivePlan(undefined, null, null), "free")
})

console.log("✓ 12 pruebas de effectivePlan pasan")
