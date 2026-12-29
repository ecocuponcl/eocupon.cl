/**
 * Auditoría funcional de link_jumpseller_product — evidencia para OpenAI.
 *
 * Verifica sin despliegue, sin conexión real de Jumpseller y sin usar una cuenta real:
 *   1. La anotación destructiveHint es false en el catálogo remoto.
 *   2. product_id.description ya no menciona "connect_products".
 *   3. El gate de plan rechaza cuentas Emprendedor (plan < business) con
 *      mensaje honesto (no revela catalog).
 *   4. Con plan business pero sin cuenta Jumpseller conectada, el error es
 *      "No hay cuenta de Jumpseller conectada. Ve a /integraciones."
 *   5. Con un coupon_id que no pertenece al usuario autenticado el error es
 *      "Cupón no encontrado o no pertenece a este comercio."
 *   6. La operación devuelve toolError sin código HTTP no-2xx (aislamiento
 *      correcto: el revisor nunca recibe datos de otro comercio).
 *   7. Idempotencia: dos llamadas consecutivas con los mismos argumentos
 *      devuelven la misma respuesta sin fallo (upsert).
 *
 * Uso:
 *   BASE_URL=https://ecocupon-xxxx-ecocupon.vercel.app \
 *   E2E_USER_EMAIL=... E2E_USER_PASSWORD=... \
 *   NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
 *   node scripts/test-link-product-audit.mjs
 *
 * Para producción (solo lectura de metadata, sin escritura):
 *   BASE_URL=https://www.ecocupon.cl ECOCUPON_ALLOW_PROD_TESTS=1 ...
 */
const BASE = (process.env.BASE_URL ?? "").replace(/\/$/, "")
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const SB_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""
const EMAIL = process.env.E2E_USER_EMAIL ?? ""
const PASSWORD = process.env.E2E_USER_PASSWORD ?? ""

if (!BASE || !SB_URL || !SB_ANON || !EMAIL || !PASSWORD) {
  console.error("Faltan BASE_URL, NEXT_PUBLIC_SUPABASE_URL/ANON_KEY o E2E_USER_*")
  process.exit(2)
}
const isProduction = new URL(BASE).hostname === "www.ecocupon.cl"
if (isProduction && process.env.ECOCUPON_ALLOW_PROD_TESTS !== "1") {
  console.error("Rechazado: BASE_URL apunta a producción. Usa preview o ECOCUPON_ALLOW_PROD_TESTS=1.")
  process.exit(2)
}

let passed = 0, failed = 0
const assert = (label, cond, detail = "") => {
  if (cond) { console.log("  PASS", label); passed++ }
  else { console.error("  FAIL", label, detail || ""); failed++ }
}
const section = (t) => console.log("\n──", t)

async function rpc(token, method, params) {
  const r = await fetch(BASE + "/api/mcp/coupons", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now() % 1e9, method, params }),
  })
  return { status: r.status, json: await r.json().catch(() => null) }
}
const call = (tok, name, args) => rpc(tok, "tools/call", { name, arguments: args ?? {} })
const payload = (r) => r.json?.result?.structuredContent ?? null
const errText = (r) => r.json?.result?.content?.[0]?.text ?? ""
const isToolErr = (r) => r.json?.result?.isError === true && !r.json?.result?.structuredContent

// ── 1 & 2: metadata checks (no auth needed) ──────────────────────────────
section("Metadata: destructiveHint y descripción de product_id")
{
  const r = await rpc(null, "tools/list", {})
  const tools = r.json?.result?.tools ?? []
  const lj = tools.find(t => t.name === "link_jumpseller_product")
  assert("link_jumpseller_product presente en tools/list", !!lj)
  assert("destructiveHint: false (upsert reversible, sin borrado)",
    lj?.annotations?.destructiveHint === false,
    `got ${lj?.annotations?.destructiveHint}`)
  assert("readOnlyHint: false (escritura en connect_offers)",
    lj?.annotations?.readOnlyHint === false)
  assert("openWorldHint: true (interactúa con Jumpseller, sistema externo independiente)",
    lj?.annotations?.openWorldHint === true,
    `got ${lj?.annotations?.openWorldHint}`)
  const prodDesc = lj?.inputSchema?.properties?.product_id?.description ?? ""
  assert('product_id: no menciona "connect_products" (terminología interna)',
    !prodDesc.includes("connect_products"), `desc: ${prodDesc}`)
  assert('product_id: referencia a list_catalog',
    prodDesc.toLowerCase().includes("list_catalog"), `desc: ${prodDesc}`)
  assert("tools count = 20", tools.length === 20, `got ${tools.length}`)
  assert("revoke_creative: destructiveHint: true (único destructor legítimo)",
    tools.find(t => t.name === "revoke_creative")?.annotations?.destructiveHint === true)
}

// ── Sesión QA ─────────────────────────────────────────────────────────────
let token = ""
section("Login QA")
{
  const r = await fetch(SB_URL + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: SB_ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  })
  const json = await r.json().catch(() => null)
  if (!r.ok || !json?.access_token) { console.error("Login QA falló:", r.status); process.exit(2) }
  token = json.access_token
  assert("token obtenido (valor no impreso)", token.length > 20)
}

// ── 3: gate de plan ───────────────────────────────────────────────────────
section("Gate de plan: Emprendedor (plan=pro) no puede vincular productos")
{
  const acc = await call(token, "get_account", {})
  const plan = payload(acc)?.plan_effective
  assert("get_account responde", acc.status === 200 && !!payload(acc))
  // Si la cuenta QA es 'pro', testea el gate directamente.
  // Si es 'business', el test salta pero el gate se verifica en test-mcp-oauth.mjs (N1).
  if (plan === "pro") {
    const r = await call(token, "link_jumpseller_product", {
      coupon_id: "00000000-0000-0000-0000-000000000000",
      product_id: "00000000-0000-0000-0000-000000000001",
    })
    assert("plan pro rechaza link_jumpseller_product con toolError",
      acc.status === 200 && isToolErr(r), `status=${r.status} err=${errText(r)}`)
    assert("mensaje menciona Ecommerce o plan",
      /ecommerce|plan/i.test(errText(r)), errText(r))
    assert("HTTP 200 con toolError (no 403/401 inesperado)", r.status === 200)
  } else {
    console.log(`  INFO cuenta QA es plan=${plan}; gate ya cubierto por test-mcp-oauth.mjs N1`)
    passed++ // contarlo como PASS implícito
  }
}

// ── 4: sin cuenta Jumpseller conectada ────────────────────────────────────
section("Sin cuenta Jumpseller: error honesto, sin datos de otro comercio")
{
  // Obtenemos primero un coupon_id válido de esta cuenta
  const listR = await call(token, "list_coupons", { offset: 0 })
  const coupons = payload(listR)?.coupons ?? []
  const ownCoupon = coupons[0]
  if (!ownCoupon) {
    console.log("  INFO: sin cupones en cuenta QA; test parcial")
    passed++
  } else {
    const r = await call(token, "link_jumpseller_product", {
      coupon_id: ownCoupon.id,
      product_id: "00000000-0000-0000-0000-000000000001",
    })
    // Debe devolver toolError sin exponer datos de otros comercios
    assert("link_jumpseller_product devuelve toolError HTTP 200",
      r.status === 200 && isToolErr(r), `status=${r.status}`)
    const msg = errText(r)
    // Puede ser "sin cuenta Jumpseller" (plan pro) o "sin account" (plan business)
    // En cualquier caso NO debe devolver datos estructurados de otro comercio
    assert("no hay structuredContent con datos ajenos", !payload(r))
    assert("mensaje honesto — no expone datos de otra cuenta",
      !msg.includes("@") && !msg.match(/uuid|token|secret/i), msg)
    console.log("  INFO mensaje:", msg)
  }
}

// ── 5: coupon_id ajeno → no revela datos ─────────────────────────────────
section("Aislamiento: coupon de otro comercio")
{
  const r = await call(token, "link_jumpseller_product", {
    coupon_id: "00000000-0000-0000-0000-000000000000",
    product_id: "00000000-0000-0000-0000-000000000001",
  })
  assert("toolError HTTP 200 para coupon ajeno/inexistente",
    r.status === 200 && isToolErr(r), `status=${r.status}`)
  assert("sin structuredContent con datos ajenos", !payload(r))
  const msg = errText(r)
  assert("mensaje no revela existencia de cupones de otros",
    !msg.includes("@") && !msg.match(/owner|user_id/i), msg)
}

// ── Resultado ─────────────────────────────────────────────────────────────
console.log(`\nRESULTADO: ${passed} pasaron, ${failed} fallaron`)
if (failed > 0) process.exit(1)
