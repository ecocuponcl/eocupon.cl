// Ejecutar únicamente con los dos comercios de revisión. Nunca registrar respuestas crudas.
import { chromium } from "@playwright/test"
import { createServerClient } from "@supabase/ssr"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createHash, randomBytes } from "node:crypto"
import { parseEnv } from "node:util"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../../", import.meta.url))
const file = name => readFileSync(root + name, "utf8")
const env = name => parseEnv(file(name))
const local = env(".env.local"), demo = env(".env.openai-demo.local")
const site = "https://www.ecocupon.cl"
const sb = local.NEXT_PUBLIC_SUPABASE_URL
const anon = local.NEXT_PUBLIC_SUPABASE_ANON_KEY
const config = JSON.parse(file("plugin-package/mcp.json")).mcpServers.ecocupon
const auth = config.extensions["com.openai"].auth
const cases = JSON.parse(file("plugin-package/plugin.json")).extensions["com.openai"].review.test_cases
const out = root + "docs/reports/openai-review-assets/" + Date.now() + "/"
mkdirSync(out, { recursive: true, mode: 0o700 })
const redirect = "http://127.0.0.1:47839/callback"
const sku = "ECO-RC1-DEMO-001"
const code = "REVISION15"
const scenes = [], cleanup = []
let stage = "configuración", sequence = 0
function check(ok, label) {
  if (!ok) { stage = label; throw new Error("Validación fallida") }
}
const random = () => randomBytes(48).toString("base64url")
const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 }, locale: "es-CL",
  recordVideo: { dir: out, size: { width: 1280, height: 720 } },
})
const page = await context.newPage()
const start = Date.now()
const wait = ms => page.waitForTimeout(ms)
function mark(label) {
  stage = label
  console.log(label)
  scenes.push({ t: (Date.now() - start) / 1000, label })
}
async function show(title, lines, duration = 4200) {
  await page.goto("about:blank")
  await page.setContent(`<style>
  body{background:#09272b;color:#edf8f4;font:24px/1.45 system-ui;padding:70px 85px}
  header{color:#a8ed95;font-size:20px;letter-spacing:2px}
  h1{font-size:39px;margin:24px 0}p{color:#b5d6d9;min-height:78px}
  section{border-left:5px solid #a8ed95;padding:16px 24px;white-space:pre-line;background:#103638}
  </style><header>ECOCUPON.CL　 /　 CLIENTE DE PRUEBA MCP　 /　 OAUTH + PKCE</header>
  <h1></h1><p></p><section></section>`)
  const test = title.startsWith("P") ? cases.positive[Number(title[1])-1] :
    title.startsWith("N") ? cases.negative[Number(title[1])-1] : null
  await page.locator("h1").evaluate((el,t) => el.textContent=t,title)
  await page.locator("p").evaluate((el,t) => el.textContent=t,test?.prompt ?? config.url)
  await page.locator("section").evaluate((el,t) => el.textContent=t,lines.join("\n"))
  mark(title)
  await wait(duration)
}

async function oauth(plan) {
  mark("Acceso demo " + plan)
  await context.clearCookies()
  const key = "OPENAI_DEMO_" + plan.toUpperCase()
  const email = demo[key+"_EMAIL"], password = demo[key+"_PASSWORD"]
  check(/^[^@]*demo[^@]*@ecocupon\.cl$/i.test(email) && password, "cuenta demo")
  const cookies = []
  const client = createServerClient(sb, anon, {
    auth: { autoRefreshToken:false },
    cookies: { getAll: () => [], setAll: values => cookies.push(...values) },
  })
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  check(!error && data.user?.email === email, "login " + plan + " HTTP " + error?.status)
  await client.auth.stopAutoRefresh()
  await context.addCookies(cookies.map(({name,value}) => ({name,value,url:site})))
  mark("Registro dinámico " + plan)
  const res = await fetch(auth.registrationUrl, {
    method:"POST", headers:{apikey:anon,"Content-Type":"application/json"},
    body:JSON.stringify({client_name:"EcoCupon · revisión " + plan,redirect_uris:[redirect],
      token_endpoint_auth_method:"none",grant_types:["authorization_code","refresh_token"],response_types:["code"]}),
  })
  const registration = await res.json()
  const id = registration.client_id
  check(res.ok && id, "registro HTTP " + res.status)
  const grant = { id, session:data.session.access_token, user:data.user.id }
  cleanup.push(grant)
  const verifier = random(), state = random()
  const query = new URLSearchParams({client_id:id,redirect_uri:redirect,response_type:"code",
    code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256",
    scope:auth.baseScopes.join(" "),state})
  mark("Consentimiento " + plan)
  // Interceptar solo el retorno del cliente local. Ningún código sale hacia otro sitio.
  let result
  await page.route(redirect+"?*", async route => {
    result = new URL(route.request().url()).searchParams
    await route.fulfill({contentType:"text/html",body:""})
  }, {times:1})
  const response = await page.goto(auth.authorizationUrl+"?"+query,{waitUntil:"domcontentloaded"})
  check(response.ok() && page.url().startsWith(site+"/oauth/consent"), "authorize HTTP "+response.status())
  const approve = page.getByRole("button",{name:/Autorizar a/})
  await approve.waitFor({timeout:15000})
  check(await page.getByText(email,{exact:true}).count() === 1,"identidad en consentimiento")
  await wait(2200)
  await approve.click()
  await page.waitForURL(redirect+"?*", {timeout:15000})
  check(result?.get("state")===state && result.get("code"),"retorno PKCE")
  const token = await fetch(auth.tokenUrl,{method:"POST",headers:{apikey:anon},
    body:new URLSearchParams({grant_type:"authorization_code",code:result.get("code"),redirect_uri:redirect,
      client_id:id,code_verifier:verifier,...(registration.client_secret ? {client_secret:registration.client_secret} : {})})})
  const json = await token.json()
  check(token.ok && json.access_token,"canje HTTP "+token.status)
  grant.token = json.access_token
  return grant
}
async function revoke(grant) {
  const res = await fetch(sb+"/auth/v1/user/oauth/grants?client_id="+encodeURIComponent(grant.id),{
    method:"DELETE",signal:AbortSignal.timeout(12000),headers:{apikey:anon,Authorization:"Bearer "+grant.session}})
  check(res.ok,"revocación HTTP "+res.status)
  grant.revoked = true
}
async function rpc(grant,name,args={}) {
  stage = name
  const id = ++sequence
  const res = await fetch(config.url,{method:"POST",headers:{"Content-Type":"application/json",
    Accept:"application/json, text/event-stream",Authorization:"Bearer "+grant.token},
    body:JSON.stringify({jsonrpc:"2.0",id,method:"tools/call",params:{name,arguments:args}})})
  const json = await res.json()
  console.log(name,res.status,json.result?.isError ? "toolError" : Object.keys(json.result?.structuredContent ?? {}).join(","))
  check(json.id===id,"id RPC")
  return {res,...json}
}
async function call(...args) {
  const r = await rpc(...args)
  check(r.res.ok && !r.result?.isError && r.result?.structuredContent,args[1]+" sin resultado")
  return r.result.structuredContent
}
async function denied(grant,name,args,pattern) {
  const r = await rpc(grant,name,args)
  const msg = r.result?.content?.[0]?.text
  check(r.res.ok && r.result?.isError && !r.result.structuredContent && r.result.content.length===1 &&
    pattern.test(msg) && !msg.includes(code) && !msg.includes("@"),"rechazo "+name)
  return msg
}
try {
  check(anon && sb+"/auth/v1/oauth/authorize"===auth.authorizationUrl && config.url===site+"/api/mcp/coupons","destino")
  // Ocultar el correo antes del primer render, incluso durante la hidratación.
  await context.addInitScript(() => {
    const style = document.createElement("style")
    style.textContent = "div.rounded-xl > p.text-muted-foreground, input {visibility:hidden!important}"
    new MutationObserver((_, observer) => {
      if(document.documentElement){document.documentElement.append(style);observer.disconnect()}
    }).observe(document,{childList:true})
  })
  await show("EcoCupon · Revisión del complemento",["5 casos positivos y 3 negativos · Dos comercios demo","Respuestas del servidor resumidas en pantalla","Sin publicaciones, generación pagada ni cambios en checkout."],3500)
  const basic = await oauth("Emprendedor")
  const b = await call(basic,"get_account")
  check(b.user_id===basic.user && b.plan_effective==="pro","Emprendedor")
  const msg = await denied(basic,"list_catalog",{},/Ecommerce/i)
  await show("N1 · list_catalog",[msg])
  const eco = await oauth("Ecommerce")
  const a = await call(eco,"get_account")
  check(eco.user!==basic.user && a.user_id===eco.user && a.plan_effective==="business" &&
    a.integrations.jumpseller.connected && a.limits && /demo/i.test(a.business_name),"Ecommerce")
  await show("P1 · get_account",[a.business_name+" · "+a.plan_label,
    "Cupones usados este mes: "+a.limits.coupons_used_this_month+" · Restantes: "+(a.limits.coupons_remaining ?? "ilimitados"),
    "Jumpseller conectado"])
  const list = async () => (await call(eco,"list_coupons",{offset:0})).coupons
  const fields = {title:"Prueba de revisión",business_name:a.business_name,discount_percentage:15,coupon_code:code,
    is_public:false,conditions:"Cupón privado de revisión del complemento. No publicar."}
  const existing = (await list()).find(c=>c.coupon_code===code)
  const coupon = existing ?? await call(eco,"create_coupon",fields)
  const ref = {coupon_id:coupon.id}
  const d = await call(eco,"get_coupon",ref)
  check(d.id===coupon.id && d.title===fields.title && d.coupon_code===code && d.discount_percentage===15 &&
    d.visibility==="draft" && d.is_public===false && d.conditions===fields.conditions && !d.public_url &&
    d.dashboard_url?.endsWith("/dashboard/"+coupon.id),"borrador")
  await show(existing?"Borrador anterior · creación omitida":"P2 · create_coupon",[code+" · 15% · "+d.visibility,d.title,d.dashboard_url])
  const row = (await list()).find(c=>c.id===d.id)
  const m = await call(eco,"get_coupon_metrics",ref)
  const assets = await call(eco,"get_creative_assets",ref)
  check(row?.coupon_code===code && [m.views,m.shares_count,m.redemptions].every(Number.isFinite) &&
    assets.share_text===null && !assets.ready_to_share && assets.missing.length,"recursos")
  await show("P3 · Consulta, métricas y recursos",[d.conditions,
    "Vistas: "+m.views+" · Compartidos: "+m.shares_count+" · Canjes: "+m.redemptions,
    "Pendiente: "+assets.missing.join(", ")+" · Sin texto público"],5500)
  const catalog = await call(eco,"list_catalog")
  const matches = catalog.products.filter(p=>p.sku===sku)
  const product = matches[0]
  check(catalog.connected && matches.length===1 && product.id && product.title && product.price!=null &&
    typeof product.prep_photo_available==="boolean","catálogo demo")
  await show("P4 · list_catalog",[product.title+" · "+sku+" · $"+product.price,
    "Foto disponible: "+(product.prep_photo_available?"sí":"no")])
  check(!d.linked_product || d.linked_product.sku===sku,"vínculo previo")
  await show("P5 · Confirmación del guion demo",["Único SKU autorizado: "+sku,"Cupón privado: "+code])
  const link = await call(eco,"link_jumpseller_product",{...ref,product_id:product.id})
  const after = await call(eco,"get_coupon",ref)
  check(link.ok && link.product_id===product.id && after.linked_product?.sku===sku && after.visibility==="draft","vínculo")
  await show("P5 · link_jumpseller_product",[code+" → "+after.linked_product.sku,"Vínculo verificado con get_coupon · "+after.visibility])
  const cross = await denied(basic,"get_coupon",ref,/^Cupón no encontrado\.?$/i)
  await show("N2 · get_coupon",["Emprendedor consulta el ID privado de Ecommerce",cross])
  await revoke(eco)
  const r = await rpc(eco,"list_coupons")
  check(r.res.status===401 && /^Bearer /i.test(r.res.headers.get("www-authenticate")) && r.error && !r.result,"401 tras revocar")
  await show("N3 · list_coupons",["Consentimiento OAuth revocado · HTTP "+r.res.status,"WWW-Authenticate: Bearer · Sin datos del comercio"])
  await revoke(basic)
  writeFileSync(out+"walkthrough-scenes.json",JSON.stringify({start,scenes,created:!existing,requests:sequence},null,2))
  console.log(out,existing?"7/8 + reutilización":"8/8")
} catch (error) {
  console.error("Fallo en",stage,error.name)
  process.exitCode=1
} finally {
  for (const g of cleanup) if (!g.revoked) await revoke(g).catch(()=>{console.error("Revisar revocación demo");process.exitCode=1})
  await context.close()
  await browser.close()
  process.exit(process.exitCode ?? 0)
}
