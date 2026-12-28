/**
 * Pruebas automatizadas del MCP OAuth 2.1 de Ecocupon.
 *
 * Cubre:
 *   - Protected Resource Metadata (/.well-known/oauth-protected-resource)
 *   - HTTP 401 con WWW-Authenticate en tools/call sin token
 *   - Verificación de issuer en el 401
 *   - initialize/ping/tools/list sin token (aceptados por spec)
 *   - tools/call con token inválido → 401
 *   - tools/call con token de issuer equivocado → 401
 *   - Aislamiento (prueba estructural: consultas filtran por user_id)
 *   - MCP público: initialize/tools/list/get_onboarding_status/list_public_coupons
 *   - MCP público: rechaza herramientas privadas
 *
 * Para pruebas contra preview: BASE_URL=https://ecocupon-xxxx.vercel.app node scripts/test-mcp-oauth.mjs
 * Para pruebas locales: node scripts/test-mcp-oauth.mjs  (requiere pnpm dev corriendo)
 * Producción (www.ecocupon.cl) solo con ECOCUPON_ALLOW_PROD_TESTS=1 explícito:
 * las pruebas no deben consumir cuotas ni procesar trabajos reales de clientes.
 *
 * node scripts/test-mcp-oauth.mjs
 */

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000"
if (new URL(BASE_URL).hostname === "www.ecocupon.cl" && process.env.ECOCUPON_ALLOW_PROD_TESTS !== "1") {
  console.error("Rechazado: BASE_URL apunta a producción. Usa preview o localhost.")
  process.exit(2)
}
const MCP_URL = `${BASE_URL}/api/mcp/coupons`
const RESOURCE_METADATA_URL = `${BASE_URL}/.well-known/oauth-protected-resource`

let passed = 0, failed = 0
const assert = (label, cond, detail = "") => {
  if (cond) { console.log("  PASS", label); passed++ }
  else { console.error("  FAIL", label, detail || ""); failed++ }
}
const section = (t) => console.log("\n── " + t)

async function post(body, headers = {}) {
  const res = await fetch(MCP_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch {}
  return { status: res.status, headers: res.headers, json, text }
}

function wwwAuthHeader(headers) {
  return headers.get("www-authenticate") ?? headers.get("WWW-Authenticate") ?? ""
}

// ═════════════════════════════════════════════════════════════════════════
section("Protected Resource Metadata — /.well-known/oauth-protected-resource")
try {
  const res = await fetch(RESOURCE_METADATA_URL)
  assert("HTTP 200", res.status === 200, `got ${res.status}`)

  const meta = await res.json()

  assert("campo resource presente", typeof meta.resource === "string" && meta.resource.length > 0)
  assert("resource apunta al MCP", meta.resource.includes("/api/mcp/coupons"))
  assert("authorization_servers es array", Array.isArray(meta.authorization_servers))
  assert("authorization_servers no vacío", meta.authorization_servers.length > 0)
  assert("AS es Supabase", meta.authorization_servers[0].includes("supabase.co"))
  assert("AS termina en /auth/v1", meta.authorization_servers[0].endsWith("/auth/v1"))
  assert("bearer_methods_supported presente", Array.isArray(meta.bearer_methods_supported))
  assert("CORS header presente", res.headers.get("access-control-allow-origin") === "*")
} catch (e) {
  assert("endpoint accesible", false, e.message)
}

// ═════════════════════════════════════════════════════════════════════════
section("tools/call sin token → HTTP 401 con WWW-Authenticate")
{
  const r = await post({
    jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "get_account", arguments: {} }
  })

  assert("HTTP 401 (no 200)", r.status === 401, `got ${r.status}`)

  const www = wwwAuthHeader(r.headers)
  assert("WWW-Authenticate presente", www.length > 0, `header: ${www}`)
  assert("scheme Bearer", www.startsWith("Bearer"), `header: ${www}`)
  assert("resource_metadata en header", www.includes("resource_metadata"), `header: ${www}`)
  assert(
    "resource_metadata apunta al endpoint correcto",
    www.includes(".well-known/oauth-protected-resource"),
    `header: ${www}`
  )

  assert("body es JSON-RPC", r.json?.jsonrpc === "2.0", `body: ${r.text}`)
  assert("code -32001", r.json?.error?.code === -32001, `code: ${r.json?.error?.code}`)
}

// ═════════════════════════════════════════════════════════════════════════
section("tools/call con token de issuer incorrecto → HTTP 401")
{
  // Construir un JWT con issuer falso (payload solo, sin firma real)
  const fakePayload = btoa(JSON.stringify({
    sub: "fake-user",
    iss: "https://evil.example.com/auth/v1",
    exp: Math.floor(Date.now() / 1000) + 3600,
    iat: Math.floor(Date.now() / 1000),
  })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")
  const fakeToken = `eyJhbGciOiJIUzI1NiJ9.${fakePayload}.fakesig`

  const r = await post(
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_account", arguments: {} } },
    { Authorization: `Bearer ${fakeToken}` }
  )

  assert("HTTP 401 con issuer falso", r.status === 401, `got ${r.status}`)
  assert("mensaje menciona issuer", r.json?.error?.message?.includes("issuer"), `msg: ${r.json?.error?.message}`)
}

// ═════════════════════════════════════════════════════════════════════════
section("tools/call con token expirado → HTTP 401")
{
  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://vwjdfyljacoxwabtfoco.supabase.co"
  const expiredPayload = btoa(JSON.stringify({
    sub: "some-user-id",
    iss: `${SUPABASE_URL}/auth/v1`,
    exp: Math.floor(Date.now() / 1000) - 3600, // expirado hace 1 hora
    iat: Math.floor(Date.now() / 1000) - 7200,
  })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")
  const expiredToken = `eyJhbGciOiJIUzI1NiJ9.${expiredPayload}.fakesig`

  const r = await post(
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_account", arguments: {} } },
    { Authorization: `Bearer ${expiredToken}` }
  )

  assert("HTTP 401 con token expirado", r.status === 401, `got ${r.status}`)
  assert("mensaje menciona expiración o reautenticación", 
    r.json?.error?.message?.includes("expir") || r.json?.error?.message?.includes("reautenti"),
    `msg: ${r.json?.error?.message}`)
}

// ═════════════════════════════════════════════════════════════════════════
section("Handshake MCP sin token (spec permite initialize/ping/tools/list sin auth)")
{
  const init = await post({ jsonrpc: "2.0", id: 10, method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1.0" } }
  })
  assert("initialize → 200 (no requiere token)", init.status === 200, `got ${init.status}`)
  assert("initialize devuelve serverInfo", init.json?.result?.serverInfo?.name === "ecocupon-private")
  assert("initialize devuelve protocolVersion", typeof init.json?.result?.protocolVersion === "string")

  assert("MCP privado: bienvenida en español", init.json?.result?.instructions?.includes("español"))
  const ping = await post({ jsonrpc: "2.0", id: 11, method: "ping" })
  assert("ping → 200", ping.status === 200, `got ${ping.status}`)

  const list = await post({ jsonrpc: "2.0", id: 12, method: "tools/list" })
  assert("tools/list → 200", list.status === 200, `got ${list.status}`)
  assert("tools/list devuelve herramientas", Array.isArray(list.json?.result?.tools))
  assert("get_account presente", list.json?.result?.tools?.some(t => t.name === "get_account"))
  assert("list_coupons presente", list.json?.result?.tools?.some(t => t.name === "list_coupons"))
  assert("list_catalog presente", list.json?.result?.tools?.some(t => t.name === "list_catalog"))
  assert("get_creative_history presente", list.json?.result?.tools?.some(t => t.name === "get_creative_history"))
  assert("generate_creative presente", list.json?.result?.tools?.some(t => t.name === "generate_creative"))
  assert("preview_creative presente", list.json?.result?.tools?.some(t => t.name === "preview_creative"))
  // Catálogo remoto real: 20 herramientas únicas. (El conteo previo de 21
  // venía de un duplicado de get_coupon_metrics en el verificador, no del
  // endpoint; mcp/parity-remote.mjs ahora deduplica y exige exactamente 20.)
  assert("20 herramientas remotas únicas", list.json?.result?.tools?.length === 20,
    `tools: ${list.json?.result?.tools?.length}`)
  assert("sin duplicados en tools/list",
    new Set((list.json?.result?.tools ?? []).map(t => t.name)).size === (list.json?.result?.tools ?? []).length)
  assert("ninguna herramienta de video expuesta por MCP",
    !(list.json?.result?.tools ?? []).some(t => String(t.name).includes("video")))
  const expectedAnnotations = {
    "get_account": [true, false, false],
    "list_coupons": [true, false, false],
    "get_coupon_metrics": [true, false, false],
    "create_coupon": [false, false, true],
    "link_jumpseller_product": [false, true, false],
    "list_catalog": [true, false, false],
    "generate_creative": [false, false, true],
    "revoke_creative": [false, true, false],
  }
  for (const [name, [readOnlyHint, destructiveHint, openWorldHint]] of Object.entries(expectedAnnotations)) {
    const annotations = list.json?.result?.tools?.find(t => t.name === name)?.annotations
    assert(`MCP directorio: anotaciones explícitas de ${name}`,
      annotations?.readOnlyHint === readOnlyHint &&
      annotations?.destructiveHint === destructiveHint &&
      annotations?.openWorldHint === openWorldHint)
  }
}

// ═════════════════════════════════════════════════════════════════════════
section("Aislamiento de datos")
console.log("SKIP: las comprobaciones estructurales no sustituyen pruebas de aislamiento con dos cuentas.")
// ═════════════════════════════════════════════════════════════════════════
// Pruebas opcionales con una cuenta de pruebas del entorno elegido.
if (process.env.ECOCUPON_MCP_TEST_TOKEN) {
  section("list_coupons — contrato MCP autenticado")
  const res = await post({
    jsonrpc: "2.0", id: 21, method: "tools/call",
    params: { name: "list_coupons", arguments: { offset: 0 } },
  }, { Authorization: "Bearer " + process.env.ECOCUPON_MCP_TEST_TOKEN })
  const result = res.json?.result
  const payload = result?.structuredContent
  assert("list_coupons respondió sin error", res.status === 200 && !!result && !result.isError)
  assert("structuredContent es un objeto con coupons", !Array.isArray(payload) && Array.isArray(payload?.coupons))
  assert("página de hasta 25 cupones", payload?.coupons?.length <= 25)
  assert("texto y datos coinciden", !!payload && result?.content?.[0]?.text === JSON.stringify(payload))
} else {
  console.log("SKIP list_coupons autenticado: falta ECOCUPON_MCP_TEST_TOKEN")
}

if (process.env.ECOCUPON_MCP_OAUTH_TOKEN) {
  section("list_catalog — catálogo Jumpseller vía MCP (token OAuth)")
  const res = await post({
    jsonrpc: "2.0", id: 22, method: "tools/call",
    params: { name: "list_catalog", arguments: { search: "" } },
  }, { Authorization: "Bearer " + process.env.ECOCUPON_MCP_OAUTH_TOKEN })
  const result = res.json?.result
  const payload = result?.structuredContent
  assert("list_catalog respondió sin error", res.status === 200 && !!result && !result.isError)
  assert("connected true", payload?.connected === true)
  assert("products es array", Array.isArray(payload?.products))
} else {
  console.log("SKIP list_catalog vía OAuth: falta ECOCUPON_MCP_OAUTH_TOKEN")
}

section("MCP público — independencia verificada")
{
  const pubUrl = `${BASE_URL}/api/mcp`
  async function pub(body, extraHeaders = {}) {
    const res = await fetch(pubUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Origin": BASE_URL, ...extraHeaders },
      body: JSON.stringify(body),
    })
    const text = await res.text()
    let json = null; try { json = JSON.parse(text) } catch {}
    return { status: res.status, json }
  }

  // ping
  const ping = await pub({ jsonrpc: "2.0", id: 20, method: "ping" })
  assert("MCP público ping → 200", ping.status === 200, `got ${ping.status}`)

  // initialize con instrucciones en español
  const init = await pub({ jsonrpc: "2.0", id: 21, method: "initialize", params: { protocolVersion: "2025-06-18" } })
  assert("MCP público initialize → 200", init.status === 200, `got ${init.status}`)
  assert("serverInfo name = ecocupon-public", init.json?.result?.serverInfo?.name === "ecocupon-public",
    `name: ${init.json?.result?.serverInfo?.name}`)
  assert("initialize tiene instructions en español", typeof init.json?.result?.instructions === "string" &&
    init.json.result.instructions.includes("español"), `instructions: ${init.json?.result?.instructions}`)

  // tools/list incluye ambas herramientas públicas
  const list = await pub({ jsonrpc: "2.0", id: 22, method: "tools/list" })
  assert("MCP público tools/list → 200", list.status === 200, `got ${list.status}`)
  const pubTools = list.json?.result?.tools ?? []
  assert("list_public_coupons presente", pubTools.some(t => t.name === "list_public_coupons"),
    `tools: ${pubTools.map(t=>t.name).join(", ")}`)
  assert("get_onboarding_status presente", pubTools.some(t => t.name === "get_onboarding_status"),
    `tools: ${pubTools.map(t=>t.name).join(", ")}`)

  // get_onboarding_status
  const ob = await pub({ jsonrpc: "2.0", id: 23, method: "tools/call",
    params: { name: "get_onboarding_status", arguments: {} } })
  assert("get_onboarding_status → 200", ob.status === 200, `got ${ob.status}`)
  assert("sin isError", !ob.json?.result?.isError, `result: ${JSON.stringify(ob.json?.result)}`)
  const sc = ob.json?.result?.structuredContent
  assert("mode = public_demo", sc?.mode === "public_demo", `mode: ${sc?.mode}`)
  assert("welcome en español", typeof sc?.welcome === "string" && sc.welcome.length > 0, `welcome: ${sc?.welcome}`)
  assert("platformUrl presente", typeof sc?.platformUrl === "string" && sc.platformUrl.startsWith("http"),
    `platformUrl: ${sc?.platformUrl}`)
  assert("commercialActions es array", Array.isArray(sc?.commercialActions),
    `commercialActions: ${JSON.stringify(sc?.commercialActions)}`)
  assert("commercialActionsAvailableViaMcp false", sc?.commercialActionsAvailableViaMcp === false,
    `flag: ${sc?.commercialActionsAvailableViaMcp}`)
  assert("content[0].text coincide con structuredContent",
    ob.json?.result?.content?.[0]?.text === JSON.stringify(sc),
    `content.text !== JSON(structuredContent)`)

  // list_public_coupons
  const coupons = await pub({ jsonrpc: "2.0", id: 24, method: "tools/call",
    params: { name: "list_public_coupons", arguments: {} } })
  assert("list_public_coupons → 200", coupons.status === 200, `got ${coupons.status}`)
  assert("list_public_coupons sin isError", !coupons.json?.result?.isError)
  assert("structuredContent.coupons es array",
    Array.isArray(coupons.json?.result?.structuredContent?.coupons))
  assert("máximo 12 cupones", (coupons.json?.result?.structuredContent?.coupons?.length ?? 0) <= 12)

  // No acepta herramientas privadas
  const forbidden = await pub({ jsonrpc: "2.0", id: 25, method: "tools/call",
    params: { name: "create_coupon", arguments: {} } })
  assert("MCP público rechaza herramienta privada", !!forbidden.json?.error,
    `got result instead: ${JSON.stringify(forbidden.json?.result)}`)
}

console.log("\n" + "═".repeat(50))
console.log(`RESULTADO: ${passed} pasaron, ${failed} fallaron`)
if (failed > 0) process.exit(1)
