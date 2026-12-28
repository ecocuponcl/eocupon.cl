/**
 * Pruebas funcionales del webhook POST /api/webhooks/jumpseller contra un
 * entorno NO productivo (preview):
 *   - firma HMAC inválida → 401
 *   - payload ilegible → 400
 *   - firma válida con código inexistente → 200 {matched:false} idempotente
 *     (dos envíos del mismo order_id no crean registros duplicados)
 *
 * La rama "matched:true" (cupón real de un comercio con Jumpseller
 * conectado) NO se ejercita aquí para no tocar datos de clientes: su
 * aislamiento multi-comercio y su avance de estado quedan cubiertos por la
 * revisión de código + la migración 20261228160000 (PK order_id) y deben
 * validarse con un pedido de la tienda piloto cuando el titular registre el
 * webhook.
 *
 * Variables: BASE_URL (preview), WEBHOOK_SECRET (secreto de ese entorno).
 */
import { createHmac } from "node:crypto"

const BASE_URL = (process.env.BASE_URL ?? "").replace(/\/$/, "")
const SECRET = process.env.WEBHOOK_SECRET ?? ""
if (!BASE_URL || !SECRET) {
  console.error("Faltan BASE_URL o WEBHOOK_SECRET (entorno de prueba).")
  process.exit(2)
}
const host = new URL(BASE_URL).hostname
if (host === "www.ecocupon.cl" && process.env.ECOCUPON_ALLOW_PROD_TESTS !== "1") {
  console.error("Rechazado: BASE_URL apunta a producción.")
  process.exit(2)
}

let passed = 0, failed = 0
const assert = (label, cond, detail = "") => {
  if (cond) { console.log("  PASS", label); passed++ }
  else { console.error("  FAIL", label, detail || ""); failed++ }
}
const post = async (body, signature) => fetch(BASE_URL + "/api/webhooks/jumpseller", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    ...(signature ? { "jumpseller-signature": signature } : {}),
  },
  body,
})
const sign = (raw) => createHmac("sha256", SECRET).update(raw, "utf8").digest("hex")

console.log("── Firma y validación de entrada")
{
  const raw = JSON.stringify({ order: { id: "qa-order-iter05", coupon_code: "QA5MCP-0001" } })
  const bad = await post(raw, "deadbeef" + "0".repeat(56))
  assert("firma inválida → 401", bad.status === 401, `got ${bad.status}`)
  const noSig = await post(raw, null)
  assert("sin firma → 401", noSig.status === 401, `got ${noSig.status}`)
  const badJson = await post("{no-json", sign("{no-json"))
  assert("JSON inválido → 400", badJson.status === 400, `got ${badJson.status}`)
  const missing = await post(JSON.stringify({ order: { id: "qa-order-iter05" } }),
    sign(JSON.stringify({ order: { id: "qa-order-iter05" } })))
  assert("código ausente → 400", missing.status === 400, `got ${missing.status}`)
}
console.log("── Idempotencia y aislamiento")
{
  const raw = JSON.stringify({ order: { id: "qa-order-iter05-b", coupon_code: "QA5MCP-404" } })
  const sig = sign(raw)
  const first = await post(raw, sig)
  const body1 = await first.json().catch(() => null)
  assert("firma válida → 200", first.status === 200, `got ${first.status}`)
  assert("código inexistente → matched:false (sin tocar cupones)",
    body1?.matched === false, JSON.stringify(body1))
  const second = await post(raw, sig)
  const body2 = await second.json().catch(() => null)
  assert("reenvío del mismo order_id → 200 matched:false",
    second.status === 200 && body2?.matched === false, JSON.stringify(body2))
}
console.log(`RESULTADO: ${passed} pasaron, ${failed} fallaron`)
if (failed > 0) process.exit(1)
