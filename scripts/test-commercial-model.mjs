/**
 * Pruebas del nuevo modelo comercial:
 *   - Planes Instagram / Jumpseller / Agencia
 *   - Efectos de vencimiento y trial
 *   - Gates de proveedor (Publora, Instagram, Jumpseller)
 *   - Topes de publicación Publora (caps)
 *   - Free invisible pero funcional como estado interno
 *
 * node scripts/test-commercial-model.mjs
 */

let passed = 0, failed = 0
const assert = (label, cond, detail = "") => {
  if (cond) { console.log("  PASS", label); passed++ }
  else { console.error("  FAIL", label, detail || ""); failed++ }
}
const section = (t) => console.log("\n── " + t)

import {PLAN_LIMITS,normalizePlan,effectivePlan,limitsFor,providerAllowed,isPaidPlan} from "../lib/plans.ts"
import {checkPubloraCaps as checkCaps} from "../lib/publora/limits.ts"
section("Plan labels y límites")
assert("free label = Básica", PLAN_LIMITS.free.label === "Básica")
assert("pro label = Instagram", PLAN_LIMITS.pro.label === "Instagram")
assert("business label = Jumpseller", PLAN_LIMITS.business.label === "Jumpseller")
assert("agencia label = Agencia", PLAN_LIMITS.agencia.label === "Agencia")
assert("free no tiene instagram", !PLAN_LIMITS.free.instagram)
assert("pro tiene instagram", PLAN_LIMITS.pro.instagram)
assert("business tiene jumpseller", PLAN_LIMITS.business.jumpseller)
assert("agencia tiene jumpseller", PLAN_LIMITS.agencia.jumpseller)
assert("free no tiene publishing", !PLAN_LIMITS.free.publishing)
assert("pro tiene publishing", PLAN_LIMITS.pro.publishing)
assert("free: 3 cupones/mes", PLAN_LIMITS.free.couponsPerMonth === 3)
assert("pro: 50 cupones/mes", PLAN_LIMITS.pro.couponsPerMonth === 50)
assert("business: sin límite", PLAN_LIMITS.business.couponsPerMonth === null)
assert("agencia: sin límite", PLAN_LIMITS.agencia.couponsPerMonth === null)

section("effectivePlan y vencimientos")
const future = new Date(Date.now() + 86400000).toISOString()
const past = new Date(Date.now() - 86400000).toISOString()
assert("agencia activo", effectivePlan('agencia', null, future) === 'agencia')
assert("agencia vencido → free", effectivePlan('agencia', null, past) === 'free')
assert("business activo", effectivePlan('business', null, future) === 'business')
assert("business vencido → free", effectivePlan('business', null, past) === 'free')
assert("pro activo", effectivePlan('pro', null, future) === 'pro')
assert("trial activo da pro aunque guardado sea free", effectivePlan('free', future, null) === 'pro')
assert("trial vencido da free", effectivePlan('free', past, null) === 'free')
assert("sin plan y sin trial = free", effectivePlan(null, null, null) === 'free')
assert("pro vencido con trial activo da pro (trial actúa sobre free resultante)", effectivePlan('pro', future, past) === 'pro')

section("Gates de proveedor — Instagram")
assert("free no puede Instagram", !providerAllowed('free','instagram'))
assert("pro puede Instagram", providerAllowed('pro','instagram'))
assert("business puede Instagram", providerAllowed('business','instagram'))
assert("agencia puede Instagram", providerAllowed('agencia','instagram'))

section("Gates de proveedor — Jumpseller")
assert("free no puede Jumpseller", !providerAllowed('free','jumpseller'))
assert("pro no puede Jumpseller", !providerAllowed('pro','jumpseller'))
assert("business puede Jumpseller", providerAllowed('business','jumpseller'))
assert("agencia puede Jumpseller", providerAllowed('agencia','jumpseller'))

section("Gates de proveedor — Publora")
assert("free no puede Publora", !providerAllowed('free','publora'))
assert("pro puede Publora", providerAllowed('pro','publora'))
assert("business puede Publora", providerAllowed('business','publora'))
assert("agencia puede Publora", providerAllowed('agencia','publora'))

section("Gates de proveedor — Omnisend (siempre libre)")
assert("free puede Omnisend", providerAllowed('free','omnisend'))
assert("pro puede Omnisend", providerAllowed('pro','omnisend'))

section("Publora caps — límite mensual")
const now = new Date()
const tFuture = new Date(now.getTime() + 2 * 3600000) // 2h adelante
assert("14 posts = dentro del límite", checkCaps({ postsThisMonth: 14, scheduledNow: 0, scheduledAt: null }).ok)
assert("15 posts = límite exacto rechazado", !checkCaps({ postsThisMonth: 15, scheduledNow: 0, scheduledAt: null }).ok)
assert("15 posts → month_exhausted", checkCaps({ postsThisMonth: 15, scheduledNow: 0, scheduledAt: null }).reason === 'month_exhausted')

section("Publora caps — programadas simultáneas")
assert("2 programadas + nueva = ok", checkCaps({ postsThisMonth: 1, scheduledNow: 2, scheduledAt: tFuture }).ok)
assert("3 programadas + nueva = rechazado", !checkCaps({ postsThisMonth: 1, scheduledNow: 3, scheduledAt: tFuture }).ok)
assert("3 programadas → scheduled_concurrency", checkCaps({ postsThisMonth: 1, scheduledNow: 3, scheduledAt: tFuture }).reason === 'scheduled_concurrency')

section("Publora caps — horizonte de 7 días")
const t8days = new Date(now.getTime() + 8 * 86400000)
const t6days = new Date(now.getTime() + 6 * 86400000)
const tPast = new Date(now.getTime() - 1000)
assert("6 días adelante = ok", checkCaps({ postsThisMonth: 1, scheduledNow: 0, scheduledAt: t6days }).ok)
assert("8 días adelante = rechazado", !checkCaps({ postsThisMonth: 1, scheduledNow: 0, scheduledAt: t8days }).ok)
assert("8 días → horizon_invalid", checkCaps({ postsThisMonth: 1, scheduledNow: 0, scheduledAt: t8days }).reason === 'horizon_invalid')
assert("pasado → horizon_invalid", checkCaps({ postsThisMonth: 1, scheduledNow: 0, scheduledAt: tPast }).reason === 'horizon_invalid')
assert("inmediato (null) = ok", checkCaps({ postsThisMonth: 1, scheduledNow: 0, scheduledAt: null }).ok)

section("Publora caps — tamaño de video")
const mb50 = 50 * 1024 * 1024
assert("50 MB exactos = ok", checkCaps({ postsThisMonth: 1, scheduledNow: 0, scheduledAt: null, videoBytes: mb50 }).ok)
assert("50 MB + 1 byte = rechazado", !checkCaps({ postsThisMonth: 1, scheduledNow: 0, scheduledAt: null, videoBytes: mb50 + 1 }).ok)
assert("50 MB + 1 → video_too_large", checkCaps({ postsThisMonth: 1, scheduledNow: 0, scheduledAt: null, videoBytes: mb50 + 1 }).reason === 'video_too_large')

section("Visibilidad de planes (Free no es oferta pública)")
// Free sigue existiendo como estado interno; los planes visibles son los de pago
const paidPlans=Object.keys(PLAN_LIMITS).filter(isPaidPlan)
assert("free no aparece en planes de pago", !paidPlans.includes("free"))
assert("3 planes de pago definidos",paidPlans.length===3)
console.log("\n" + "═".repeat(50))
console.log(`RESULTADO: ${passed} pasaron, ${failed} fallaron`)
if (failed > 0) process.exit(1)
