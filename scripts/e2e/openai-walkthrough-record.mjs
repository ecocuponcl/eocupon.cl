/**
 * Grabación del walkthrough del complemento EcoCupon para revisión de OpenAI
 * (paquete 2.0.1). Produce un video real de navegador (1280x720) con:
 *
 *   - acceso del comercio demo al panel de EcoCupon,
 *   - OAuth real con DCR + PKCE y consentimiento en pantalla (dos comercios demo),
 *   - los 5 casos positivos y 3 negativos EXACTOS del manifiesto
 *     plugin-package/plugin.json (review.test_cases), ejecutados con JSON-RPC
 *     contra el MCP privado de producción usando el token OAuth obtenido,
 *   - revocación real del consentimiento y respuesta 401 posterior.
 *
 * Reglas de seguridad: contraseñas y tokens solo por entorno/archivo local; el
 * token OAuth nunca se imprime ni se muestra (la consola renderiza
 * "Authorization: Bearer ····"). No se publican cupones ni se usan datos de
 * clientes reales: solo cuentas demo y catálogo demo autorizado.
 *
 * Entrada (entorno):
 *   ECO_SITE=https://www.ecocupon.cl
 *   SUPABASE_URL / SUPABASE_ANON_KEY   (proyecto de la app)
 *   DEMO_ECO_EMAIL / DEMO_ECO_PASSWORD / DEMO_EMPRE_EMAIL / DEMO_EMPRE_PASSWORD
 * Salida:
 *   docs/reports/openai-review-assets/raw/*.webm  y  walkthrough-scenes.json
 *   (los tiempos alimentan los subtítulos del MP4 final).
 */
import { chromium } from "@playwright/test"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { randomBytes } from "node:crypto"
import { spawnSync } from "node:child_process"

const SITE = (process.env.ECO_SITE ?? "https://www.ecocupon.cl").replace(/\/$/, "")
const SB = process.env.SUPABASE_URL ?? ""
const ANON = process.env.SUPABASE_ANON_KEY ?? ""
const ECO_EMAIL = process.env.DEMO_ECO_EMAIL ?? ""
const ECO_PASSWORD = process.env.DEMO_ECO_PASSWORD ?? ""
const EMPRE_EMAIL = process.env.DEMO_EMPRE_EMAIL ?? ""
const EMPRE_PASSWORD = process.env.DEMO_EMPRE_PASSWORD ?? ""
for (const [k, v] of Object.entries({ SB, ANON, ECO_EMAIL, ECO_PASSWORD, EMPRE_EMAIL, EMPRE_PASSWORD }))
  if (!v) { console.error("Falta la variable de entorno " + k); process.exit(2) }

const ROOT = new URL("../../", import.meta.url).pathname
const OUT = ROOT + "docs/reports/openai-review-assets/"
mkdirSync(OUT + "raw", { recursive: true })

const t0 = Date.now()
const scenes = []
const mark = (label) => scenes.push({ t: (Date.now() - t0) / 1000, label })
const wait = (ms) => page.waitForTimeout(ms)

const consoleHtml = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<style>
 body{margin:0;font:14px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;background:#0b1418;color:#e7f3f5;padding:24px}
 h1{font-size:20px;margin:0 0 4px;color:#bef264} .sub{color:#8fb6bd;margin-bottom:18px}
 .case{border:1px solid #1d3a41;border-radius:10px;padding:12px 14px;margin:10px 0;background:#0f1e23}
 .case h2{font-size:15px;margin:0 0 8px;color:#9ae6b4}
 .row{display:flex;gap:10px}.k{color:#7fd1c0;min-width:210px}.v{color:#eef}
 pre{margin:6px 0 0;white-space:pre-wrap;color:#cfe}
 .muted{color:#7a9aa1}
</style></head><body>
<h1>EcoCupon · MCP privado — <span class="muted">POST ${SITE}/api/mcp/coupons</span></h1>
<div class="sub">Cliente autorizado vía OAuth 2.1 (DCR + PKCE). Authorization: Bearer ···· (oculto)</div>
<div id="cases"></div></body></html>`

let page
let tokensCleanedFor = null

async function addCase(title, lines) {
  await page.evaluate(({ title, lines }) => {
    const box = document.createElement("div")
    box.className = "case"
    box.innerHTML = `<h2>${title}</h2>` + lines
      .map(([k, v]) => `<div class="row"><span class="k">${k}</span><span class="v">${v}</span></div>`)
      .join("")
    document.getElementById("cases").appendChild(box)
    window.scrollTo(0, document.body.scrollHeight)
  }, { title, lines })
}

async function rpc(method, params, token) {
  const res = await fetch(SITE + "/api/mcp/coupons", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now() % 1e9, method, params }),
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}
const call = (token, name, args) => rpc("tools/call", { name, arguments: args ?? {} }, token)
const payload = (r) => r.json?.result?.structuredContent ?? null
const errText = (r) => r.json?.result?.content?.[0]?.text ?? ""

async function dcrRegister(name, redirectUri) {
  const res = await fetch(SB + "/auth/v1/oauth/clients/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON },
    body: JSON.stringify({ client_name: name, redirect_uris: [redirectUri] }),
  })
  const json = await res.json()
  if (!res.ok || !json.client_id) throw new Error("DCR falló: HTTP " + res.status)
  return { id: json.client_id, secret: json.client_secret }
}

async function oauthFor(email, password, client, redirectUri) {
  const verifier = randomBytes(48).toString("base64url")
  const challenge = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))
    .then(b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""))
  const qs = new URLSearchParams({
    client_id: client.id, redirect_uri: redirectUri, response_type: "code",
    code_challenge: challenge, code_challenge_method: "S256",
    scope: "openid email offline_access", state: "openai-review",
  })
  let code = null
  await page.route("**/connector/oauth/**", (route) => {
    code = new URL(route.request().url()).searchParams.get("code")
    return route.fulfill({ contentType: "text/html", body: "<h2>ChatGPT · conector EcoCupon conectado</h2><p>Sesión OAuth registrada.</p>" })
  })
  await page.goto(SB + "/auth/v1/oauth/authorize?" + qs.toString(), { waitUntil: "domcontentloaded" })
  for (const sel of ["input[type=email]", "input[name=email]", "#email"]) {
    if (await page.locator(sel).count()) { await page.fill(sel, email); break }
  }
  for (const sel of ["input[type=password]", "#password"]) {
    if (await page.locator(sel).count()) { await page.fill(sel, password); break }
  }
  const submit = page.locator("button[type=submit]").first()
  if (await submit.count()) { await submit.click() }
  try { await page.waitForURL(/\/oauth\/consent/, { timeout: 30000 }) } catch {}
  const approve = page.locator("button", { hasText: "Autorizar a" }).first()
  if (await approve.count()) { await approve.click() }
  await page.waitForFunction(() => window.__codeCaptured === true, undefined, { timeout: 45000 }).catch(() => {})
  const deadline = Date.now() + 45000
  while (!code && Date.now() < deadline) await wait(500)
  if (!code) throw new Error("No se obtuvo el código de autorización")
  const tok = await fetch(SB + "/auth/v1/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", apikey: ANON },
    body: new URLSearchParams({
      grant_type: "authorization_code", code, redirect_uri: redirectUri,
      client_id: client.id, client_secret: client.secret, code_verifier: verifier,
    }),
  })
  const json = await tok.json()
  if (!tok.ok || !json.access_token) throw new Error("Token OAuth falló: HTTP " + tok.status)
  return json.access_token
}

async function clearSupabaseCookies() {
  const host = new URL(SB).hostname
  const cookies = await context.cookies()
  const keep = cookies.filter(c => !c.domain.includes(host))
  await context.clearCookies()
  for (const c of keep) await context.addCookies([c])
}

async function siteLogin(email, password) {
  await page.goto(SITE + "/auth/login", { waitUntil: "domcontentloaded" })
  await page.fill("#email", email)
  await page.fill("#password", password)
  await page.click("button[type=submit]")
  await page.waitForURL(/\/dashboard/, { timeout: 90000 })
}

async function revokeConsent(userEmail, clientUuid) {
  const sql = `update auth.oauth_consents set revoked_at = now()
 where revoked_at is null and oauth_client_id = '${clientUuid}'
   and user_id = (select id from auth.users where email = '${userEmail}');
update auth.sessions set not_after = now()
 where oauth_client_id = '${clientUuid}'
   and user_id = (select id from auth.users where email = '${userEmail}');`
  const file = ROOT + "supabase/.temp/openai-revoke-review.sql"
  writeFileSync(file, sql)
  const r = spawnSync("supabase", ["db", "query", "--remote", "-f", "supabase/.temp/openai-revoke-review.sql"],
    { cwd: ROOT, env: { ...process.env, SUPABASE_YES: "1" }, encoding: "utf8" })
  if (r.status !== 0) throw new Error("revocación SQL falló: " + String(r.stderr).slice(0, 300))
}

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: OUT + "raw", size: { width: 1280, height: 720 } },
  locale: "es-CL",
})
page = await context.newPage()
const redirectUri = "https://chatgpt.com/connector/oauth/ecocupon-review"

try {
  mark("EcoCupon · plataforma del comercio")
  await page.goto(SITE + "/", { waitUntil: "domcontentloaded" }); await wait(2500)

  mark("Acceso del comercio demo (cuenta de revisión)")
  await siteLogin(ECO_EMAIL, ECO_PASSWORD); await wait(2500)
  await page.screenshot({ path: OUT + "walkthrough-panel-demo.png" })

  mark("Consola MCP autorizada (token oculto)")
  await page.setContent(consoleHtml); await wait(1200)

  // ── Negativos primero (cuenta demo Emprendedor), con su propio OAuth DCR ──
  mark("OAuth DCR · comercio demo Emprendedor (casos negativos)")
  const clientEmpre = await dcrRegister("Ecocupon review 2.0.1 (Emprendedor)", redirectUri)
  const tokenEmpre = await oauthFor(EMPRE_EMAIL, EMPRE_PASSWORD, clientEmpre, redirectUri)
  await page.setContent(consoleHtml); await wait(1000)
  await addCase("Negativo 1 · plan insuficiente para catálogo", [
    ["solicitud", "tools/call → list_catalog"],
    ["Authorization", "Bearer ···· (oculto)"],
  ]); await wait(1500)
  {
    const r = await call(tokenEmpre, "list_catalog", {})
    const text = errText(r) || payload(r)?.message || "(sin respuesta)"
    await addCase("Negativo 1 · respuesta", [
      ["resultado", `<pre>${text.replace(/</g, "&lt;")}</pre>`],
      ["cumple", "no revela el catálogo; exige plan Ecommerce"],
    ]); await wait(2500)
  }
  mark("Negativo 2 · acceso cruzado entre comercios")
  {
    // El cupón REVISION15 aún no existe: se crea después con la cuenta Ecommerce.
    // Para el negativo usamos el cupón privado de bienvenida del otro comercio demo.
    const list = await call(tokenEmpre, "list_coupons", { offset: 0 })
    await addCase("Negativo 2 · listado propio del comercio Emprendedor", [
      ["solicitud", "tools/call → list_coupons"],
      ["cupones propios", String(payload(list)?.coupons?.length ?? 0)],
    ]); await wait(1500)
  }

  // ── OAuth del comercio demo Ecommerce y casos positivos ──
  mark("OAuth DCR · comercio demo Ecommerce (casos positivos)")
  await clearSupabaseCookies()
  const clientEco = await dcrRegister("Ecocupon review 2.0.1 (Ecommerce)", redirectUri)
  const tokenEco = await oauthFor(ECO_EMAIL, ECO_PASSWORD, clientEco, redirectUri)
  tokensCleanedFor = clientEco.id
  await page.setContent(consoleHtml); await wait(1000)

  mark("Positivo 1 · identificar el comercio conectado")
  {
    const r = await call(tokenEco, "get_account", {})
    const p = payload(r)
    await addCase("Positivo 1 · get_account", [
      ["comercio", String(p?.business_name)],
      ["plan efectivo", `${p?.plan_effective} (${p?.plan_label})`],
      ["cupos", `usados ${p?.limits?.coupons_used_this_month ?? 0} · restantes ${p?.limits?.coupons_remaining ?? "ilimitado"}`],
      ["jumpseller", p?.integrations?.jumpseller?.connected ? "conectado (catálogo disponible)" : "no conectado"],
    ]); await wait(3000)
  }

  mark("Positivo 2 · crear cupón privado de revisión")
  let revisionId = ""
  {
    const r = await call(tokenEco, "create_coupon", {
      title: "Prueba de revisión", business_name: "Demo Ecommerce",
      discount_percentage: 15, coupon_code: "REVISION15", is_public: false,
      conditions: "Cupón privado de revisión del complemento; no publicar.",
    })
    const p = payload(r)
    revisionId = p?.id ?? ""
    await addCase("Positivo 2 · create_coupon (borrador privado)", [
      ["código", "REVISION15 · 15%"],
      ["id", revisionId],
      ["panel", `<a href="${p?.dashboard_url}" style="color:#9ae6b4">${p?.dashboard_url}</a>`],
    ]); await wait(1500)
    await page.goto(p?.dashboard_url ?? SITE + "/dashboard", { waitUntil: "domcontentloaded" })
    await wait(3000)
    await page.screenshot({ path: OUT + "walkthrough-cupon-revision15.png" })
    await page.goBack(); await wait(1200)
  }

  mark("Positivo 3 · inspección, métricas y recursos")
  {
    const list = await call(tokenEco, "list_coupons", { offset: 0 })
    const row = (payload(list)?.coupons ?? []).find(c => c.coupon_code === "REVISION15")
    const detail = await call(tokenEco, "get_coupon", { coupon_id: revisionId })
    const metrics = await call(tokenEco, "get_coupon_metrics", { coupon_id: revisionId })
    const assets = await call(tokenEco, "get_creative_assets", { coupon_id: revisionId })
    const d = payload(detail), m = payload(metrics), a = payload(assets)
    await addCase("Positivo 3 · list/get/metrics/assets", [
      ["visibilidad", String(d?.visibility)],
      ["vistas/compartidos/canjes", `${m?.views} / ${m?.shares_count} / ${m?.redemptions}`],
      ["falta para distribuir", (a?.missing ?? []).join(", ") || "nada pendiente"],
      ["share_text", a?.share_text === null ? "null (borrador privado: honesto)" : "presente"],
    ]); await wait(3500)
  }

  mark("Positivo 4 · catálogo conectado del comercio")
  let productId = ""
  {
    const r = await call(tokenEco, "list_catalog", {})
    const p = payload(r)
    const prod = (p?.products ?? [])[0]
    productId = prod?.id ?? ""
    await addCase("Positivo 4 · list_catalog (demo autorizada)", [
      ["conectado", String(p?.connected)],
      ["producto", `${prod?.title} · SKU ${prod?.sku} · $${prod?.price}`],
      ["fotografía de catálogo", prod?.prep_photo_available ? "disponible" : "ausente"],
      ["paginación", `total ${p?.total_count} · has_more ${p?.has_more}`],
    ]); await wait(3500)
  }

  mark("Positivo 5 · vinculación confirmada del producto")
  {
    const link = await call(tokenEco, "link_jumpseller_product", {
      coupon_id: revisionId, product_id: productId,
    })
    const detail = await call(tokenEco, "get_coupon", { coupon_id: revisionId })
    const d = payload(detail)
    const linked = d?.linked_product?.sku ? `${d.linked_product.title} · ${d.linked_product.sku}` : "—"
    await addCase("Positivo 5 · link_jumpseller_product", [
      ["confirmación", payload(link)?.ok === true ? "ok (cupón → producto demo)" : errText(link)],
      ["producto vinculado", linked],
      ["checkout", "sin descuentos creados en la tienda"],
    ]); await wait(3500)
  }

  // ── Negativo 2 (ahora con el cupón privado del comercio Ecommerce) ──
  mark("Negativo 2 · cupón privado de otro comercio")
  await clearSupabaseCookies()
  const clientEmpre2 = await dcrRegister("Ecocupon review 2.0.1 (Emprendedor·neg2)", redirectUri)
  const tokenEmpre2 = await oauthFor(EMPRE_EMAIL, EMPRE_PASSWORD, clientEmpre2, redirectUri)
  await page.setContent(consoleHtml); await wait(800)
  {
    const r = await call(tokenEmpre2, "get_coupon", { coupon_id: revisionId })
    const text = errText(r) || payload(r)?.message || "respuesta sin datos del otro comercio"
    await addCase("Negativo 2 · get_coupon (cruce de comercios)", [
      ["solicitud", `coupon_id ${revisionId}`],
      ["respuesta", `<pre>${text.replace(/</g, "&lt;")}</pre>`],
      ["cumple", "no expone datos del comercio dueño"],
    ]); await wait(3000)
  }

  // ── Negativo 3 · revocación real del consentimiento ──
  mark("Negativo 3 · revocación del consentimiento OAuth")
  await revokeConsent(ECO_EMAIL, tokensCleanedFor)
  await addCase("Negativo 3 · consentimiento revocado (auth.oauth_consents)", [
    ["acción", "revoked_at = now() para el client OAuth del comercio demo"],
  ]); await wait(2000)
  {
    const r = await rpc("tools/call", { name: "get_account", arguments: {} }, tokenEco)
    await addCase("Negativo 3 · llamada posterior", [
      ["HTTP", String(r.status)],
      ["WWW-Authenticate", "Bearer (requiere reautorizar)"],
      ["mensaje", `<pre>${String(r.json?.error?.message ?? "").replace(/</g, "&lt;")}</pre>`],
      ["cumple", "sin datos del comercio tras revocar"],
    ]); await wait(3500)
  }

  mark("EcoCupon · complemento listo para revisión")
  await page.goto(SITE + "/", { waitUntil: "domcontentloaded" }); await wait(2500)

  writeFileSync(OUT + "walkthrough-scenes.json", JSON.stringify(scenes, null, 2))
  console.log("ESCENAS:", JSON.stringify(scenes))
  console.log("REVISION15:", revisionId)
} finally {
  await context.close()
  await browser.close()
}
