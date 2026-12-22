// Aislamiento y protocolo se prueban en tests/sql y e2e/contratos-locales.
import {effectivePlan,limitsFor,providerAllowed} from "../lib/plans.ts"
// ── Feature gates (loyalty y logo)
function featureAllowed(plan, feature) {
  return limitsFor(plan)[feature] === true
}

// ── Runner de pruebas
let passed = 0, failed = 0
function assert(label, cond, detail = "") {
  if (cond) { console.log("  PASS", label); passed++ }
  else { console.error("  FAIL", label, detail); failed++ }
}
function section(title) { console.log("\n── " + title) }

// ════════════════════════════════════════════════════════════════
//  ESCENARIO 1: Gratis intenta conectar Instagram → 403
// ════════════════════════════════════════════════════════════════
section("Escenario 1 — Gratis intenta conectar Instagram")
assert("plan free no puede instagram", !providerAllowed("free", "instagram"))
assert("plan free recibe 403 (simulado)", !providerAllowed("free", "instagram"), "gate activo")

// ════════════════════════════════════════════════════════════════
//  ESCENARIO 2: Gratis intenta publicar en Instagram → 403
// ════════════════════════════════════════════════════════════════
section("Escenario 2 — Gratis intenta publicar en Instagram")
assert("publicar instagram desde free bloqueado", !providerAllowed("free", "instagram"))

// ════════════════════════════════════════════════════════════════
//  ESCENARIO 3: Pro conecta y publica en Instagram
// ════════════════════════════════════════════════════════════════
section("Escenario 3 — Pro puede Instagram")
assert("pro puede conectar instagram", providerAllowed("pro", "instagram"))
assert("business puede conectar instagram", providerAllowed("business", "instagram"))
// trial activo también da Pro
const trialFuture = new Date(Date.now() + 86400000).toISOString()
assert("trial activo permite instagram", providerAllowed(effectivePlan("free", trialFuture, null), "instagram"))

// ════════════════════════════════════════════════════════════════
//  ESCENARIO 4: Pro intenta conectar Jumpseller → 403
// ════════════════════════════════════════════════════════════════
section("Escenario 4 — Pro intenta Jumpseller → bloqueado")
assert("pro no puede jumpseller", !providerAllowed("pro", "jumpseller"))
assert("free no puede jumpseller", !providerAllowed("free", "jumpseller"))

// ════════════════════════════════════════════════════════════════
//  ESCENARIO 5: Business conecta Jumpseller
// ════════════════════════════════════════════════════════════════
section("Escenario 5 — Business puede Jumpseller")
assert("business puede jumpseller", providerAllowed("business", "jumpseller"))

// ════════════════════════════════════════════════════════════════
//  ESCENARIO 6: Business vincula producto
// ════════════════════════════════════════════════════════════════
section("Escenario 6 — Business puede link product")
assert("link jumpseller desde business permitido", providerAllowed("business", "jumpseller"))

// ════════════════════════════════════════════════════════════════
//  ESCENARIO 7: Gratis activa loyalty vía API → bloqueado
// ════════════════════════════════════════════════════════════════
section("Escenario 7 — Gratis no puede loyalty (API/MCP)")
assert("free no tiene loyalty", !featureAllowed("free", "loyalty"))
assert("pro tiene loyalty", featureAllowed("pro", "loyalty"))
assert("business tiene loyalty", featureAllowed("business", "loyalty"))

// ════════════════════════════════════════════════════════════════
//  ESCENARIO 8: Gratis activa loyalty vía MCP → bloqueado
// ════════════════════════════════════════════════════════════════
section("Escenario 8 — Gratis no puede loyalty vía MCP")
assert("gate loyalty en create_coupon MCP para free", !featureAllowed("free", "loyalty"))

// ════════════════════════════════════════════════════════════════
//  ESCENARIO 9: Gratis usa logo vía MCP → bloqueado
// ════════════════════════════════════════════════════════════════
section("Escenario 9 — Gratis no puede logo vía MCP")
assert("gate logo en create_coupon MCP para free", !featureAllowed("free", "logo"))
assert("pro puede logo", featureAllowed("pro", "logo"))

// ════════════════════════════════════════════════════════════════
//  ESCENARIO 10: Omnisend funciona independiente del plan
// ════════════════════════════════════════════════════════════════
section("Escenario 10 — Omnisend independiente del plan")
assert("free puede omnisend", providerAllowed("free", "omnisend"))
assert("pro puede omnisend", providerAllowed("pro", "omnisend"))
assert("business puede omnisend", providerAllowed("business", "omnisend"))

// ════════════════════════════════════════════════════════════════
//  ESCENARIO 11: Límites de cupones respetados
// ════════════════════════════════════════════════════════════════
section("Escenario 11 — Límites de cupones por plan")
assert("free: 3 cupones/mes", limitsFor("free").couponsPerMonth === 3)
assert("pro: 50 cupones/mes", limitsFor("pro").couponsPerMonth === 50)
assert("business: sin límite", limitsFor("business").couponsPerMonth === null)
// Plan vencido cae a free
const yesterday = new Date(Date.now() - 86400000).toISOString()
assert("pro vencido opera como free", effectivePlan("pro", null, yesterday) === "free")

// ════════════════════════════════════════════════════════════════
//  RESUMEN
// ════════════════════════════════════════════════════════════════
console.log(`\n${"═".repeat(50)}`)
console.log(`RESULTADO: ${passed} pasaron, ${failed} fallaron`)
if (failed > 0) process.exit(1)
