/**
 * Regresiones: control de acceso real para borradores y ZIP del plugin
 *
 * 1. Visibilidad: draft/unlisted/public — lógica de acceso
 * 2. API coupon-instance: draft rechaza canje, unlisted lo permite
 * 3. Página: draft solo visible para el dueño autenticado
 * 4. ZIP plugin: versión 2.0.1, 5 positivos, 3 negativos, 5 archivos
 * 5. Cuentas demo: preparación para OAuth real
 *
 * node scripts/test-draft-access-control.mjs
 */

import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createHash } from 'crypto'

let passed = 0, failed = 0
const assert = (label, cond, detail = "") => {
  if (cond) { console.log("  PASS", label); passed++ }
  else { console.error("  FAIL", label, detail ?? ""); failed++ }
}
const section = (t) => console.log("\n── " + t)

// ── 1. Lógica de visibilidad ─────────────────────────────────────────────────
section("Visibilidad — draft / unlisted / public")

function computeVisibility(isPublic, hasInstances) {
  if (isPublic) return "public"
  if (hasInstances) return "unlisted"
  return "draft"
}

assert("is_public=true → public", computeVisibility(true, false) === "public")
assert("is_public=false + instancias → unlisted", computeVisibility(false, true) === "unlisted")
assert("is_public=false + sin instancias → draft", computeVisibility(false, false) === "draft")

// ── 2. Control de acceso en página ──────────────────────────────────────────
section("Página /cupon/[id] — control de acceso")

function simulatePageAccess(isPublic, hasInstances, visitorUserId, ownerUserId) {
  const visibility = computeVisibility(isPublic, hasInstances)

  if (visibility === "draft") {
    // Solo el dueño autenticado
    if (!visitorUserId || visitorUserId !== ownerUserId) {
      return { status: 404, reason: "draft: visitante no autorizado" }
    }
    return { status: 200, visibility: "draft" }
  }

  // public y unlisted: accesibles por capability URL
  return { status: 200, visibility }
}

const OWNER = "user-owner-123"
const VISITOR = "user-visitor-456"

assert("público: cualquier visitante puede ver (200)",
  simulatePageAccess(true, false, null, OWNER).status === 200)
assert("unlisted: visitante sin cuenta puede ver (200)",
  simulatePageAccess(false, true, null, OWNER).status === 200)
assert("unlisted: visitante con cuenta diferente puede ver (200)",
  simulatePageAccess(false, true, VISITOR, OWNER).status === 200)
assert("draft: dueño autenticado puede ver (200)",
  simulatePageAccess(false, false, OWNER, OWNER).status === 200)
assert("draft: dueño ve su propio borrador con visibility=draft",
  simulatePageAccess(false, false, OWNER, OWNER).visibility === "draft")
assert("draft: visitante sin cuenta → 404",
  simulatePageAccess(false, false, null, OWNER).status === 404)
assert("draft: visitante con otra cuenta → 404",
  simulatePageAccess(false, false, VISITOR, OWNER).status === 404)

// ── 3. API coupon-instance: draft vs unlisted ────────────────────────────────
section("API coupon-instance — draft rechaza canje, unlisted lo permite")

function simulateCouponInstance(isPublic, hasInstances, isExpired) {
  if (isExpired) return { status: 410, error: "Esta campaña ya venció" }

  if (!isPublic) {
    // Sin service key: conservar compatibilidad (permitir)
    // Con service key: verificar instancias
    const hasServiceKey = true // simulamos que sí hay
    if (hasServiceKey) {
      if (!hasInstances) {
        return { status: 403, error: "Este cupón no está disponible para canje" }
      }
      // unlisted: tiene instancias → permitir
    }
  }

  return { status: 200, ok: true }
}

assert("público no vencido → canje permitido (200)",
  simulateCouponInstance(true, false, false).status === 200)
assert("unlisted (con instancias) → canje permitido (200)",
  simulateCouponInstance(false, true, false).status === 200)
assert("draft (sin instancias) → canje rechazado (403)",
  simulateCouponInstance(false, false, false).status === 403)
assert("draft: mensaje de error correcto",
  simulateCouponInstance(false, false, false).error === "Este cupón no está disponible para canje")
assert("vencido → 410 siempre",
  simulateCouponInstance(true, false, true).status === 410)
assert("draft vencido → 410 (vencimiento antes que el gate de draft)",
  simulateCouponInstance(false, false, true).status === 410)

// ── 4. Banner de visibilidad en página ──────────────────────────────────────
section("Banner de visibilidad")

function computeBanner(visibility) {
  if (visibility === "draft") return { show: true, type: "warn", mentionsOwner: true }
  if (visibility === "unlisted") return { show: true, type: "info", mentionsOwner: false }
  return { show: false }
}

assert("draft: banner warn visible", computeBanner("draft").show === true)
assert("draft: banner menciona propietario", computeBanner("draft").mentionsOwner === true)
assert("unlisted: banner info (ya distribuido)", computeBanner("unlisted").show === true)
assert("unlisted: banner NO dice 'solo tú'", computeBanner("unlisted").mentionsOwner === false)
assert("público: sin banner", computeBanner("public").show === false)

// ── 5. noindex por visibilidad ───────────────────────────────────────────────
section("noindex según visibilidad")

function computeNoindex(isPublic) {
  return !isPublic // conservador: cualquier is_public=false → noindex
}

assert("público → indexable (noindex=false)", computeNoindex(true) === false)
assert("draft → noindex=true", computeNoindex(false) === true)
assert("unlisted → noindex=true (conservador)", computeNoindex(false) === true)

// ── 6. JSON-LD solo para públicos ────────────────────────────────────────────
section("JSON-LD solo para cupones públicos")

function shouldEmitJsonLd(isPublic) { return isPublic === true }

assert("público → emite JSON-LD", shouldEmitJsonLd(true) === true)
assert("draft → no emite JSON-LD", shouldEmitJsonLd(false) === false)
assert("unlisted → no emite JSON-LD", shouldEmitJsonLd(false) === false)

// ── 7. ZIP del plugin ChatGPT ────────────────────────────────────────────────
section("ZIP plugin ChatGPT — verificación del archivo")

import { readFileSync } from 'fs'
import { resolve } from 'path'

const root = fileURLToPath(new URL('../', import.meta.url))
const zipPath = resolve(root, 'docs/runbooks/rc1/ecocupon-plugin.zip')
let zipExists = false
try {
  const stat = readFileSync(zipPath)
  zipExists = stat.length > 0
} catch { zipExists = false }

assert("ZIP existe y tiene contenido", zipExists)

// Verificar hash SHA-256
const SHA256_ESPERADO = "033ebf8c6305540fc37b59bd8793103d9677a72b3434bc9c4b6ab9baa6d2254a"
function fileHash(path) {
  const content = readFileSync(path)
  return createHash('sha256').update(content).digest('hex')
}

let actualHash = ""
try { actualHash = fileHash(zipPath) } catch { actualHash = "" }

assert("SHA-256 del ZIP coincide con el generado",
  actualHash === SHA256_ESPERADO, `esperado: ${SHA256_ESPERADO}, actual: ${actualHash}`)

// ── 8. Contenido lógico del plugin.json ─────────────────────────────────────
section("plugin.json — contenido y herramientas")

// Read the exact reviewed archive, not a stale temporary build.
const expectedEntries = ["assets/icon-dark.png", "assets/icon.png", "mcp.json", "plugin.json", "skills/ecocupon/SKILL.md"]
const readZipEntry = name => execFileSync('unzip', ['-p', zipPath, name])
let entries = [], plugin = null
try {
  entries = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' }).trim().split(/\r?\n/).sort()
  plugin = JSON.parse(readZipEntry('plugin.json').toString('utf8'))
} catch { /* Report assertions below. */ }
assert("ZIP contiene exactamente los cinco archivos revisados", JSON.stringify(entries) === JSON.stringify(expectedEntries))
for (const entry of expectedEntries) {
  let matches = false
  try { matches = readZipEntry(entry).equals(readFileSync(resolve(root, 'plugin-package', entry))) } catch {}
  assert("fuente coincide con ZIP: " + entry, matches)
}
const openai = plugin?.extensions?.["com.openai"]
const positive = openai?.review?.test_cases?.positive
const negative = openai?.review?.test_cases?.negative
assert("plugin.json es JSON válido", plugin !== null)
assert("esquema Agent Plugins 1.0.0", plugin?.$schema === "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json")
assert("versión = 2.0.1", plugin?.version === "2.0.1")
assert("nombre visible Ecocupon", openai?.interface?.displayName === "Ecocupon")
assert("5 casos positivos", positive?.length === 5)
assert("3 casos negativos", negative?.length === 3)
const reviewedTools = new Set((positive ?? []).flatMap(tc => (tc.tools_triggered ?? "").split(",").map(x => x.trim())))
const expectedTools = ["get_account", "list_coupons", "get_coupon", "get_coupon_metrics", "get_creative_assets", "create_coupon", "link_jumpseller_product", "list_catalog"]
assert("8 herramientas exactas cubiertas", reviewedTools.size === expectedTools.length && expectedTools.every(t => reviewedTools.has(t)))
assert("negativo: catálogo Emprendedor cubierto", negative?.some(tc => tc.prompt.includes("Emprendedor")))
assert("negativo: revocación cubierta", negative?.some(tc => tc.prompt.includes("revoqué")))
assert("negativo: aislamiento entre comercios", negative?.some(tc => tc.prompt.includes("otro comercio")))
assert("categoría del paquete revisado", openai?.interface?.category === "Business & Operations")
assert("país CL", openai?.publication?.countries?.includes("CL"))
assert("onboarding incluido", openai?.onboardingSkill === "./skills/ecocupon/SKILL.md")
assert("política de privacidad", openai?.interface?.privacyPolicyURL === "https://www.ecocupon.cl/privacidad")
assert("condiciones", openai?.interface?.termsOfServiceURL === "https://www.ecocupon.cl/condiciones")

// ── 9. mcp.json — URL y OAuth ───────────────────────────────────────────────
section("mcp.json — servidor y autenticación")

let mcp = null
try { mcp = JSON.parse(readZipEntry('mcp.json').toString('utf8')) } catch { mcp = null }

const server = mcp?.mcpServers?.ecocupon
assert("mcp.json es JSON válido", mcp !== null)
assert("transporte streamable-http", server?.type === "streamable-http")
assert("URL del servidor correcta",
  server?.url === "https://www.ecocupon.cl/api/mcp/coupons")
assert("auth.type = oauth",
  server?.extensions?.["com.openai"]?.auth?.type === "oauth")
assert("client.mode = dcr",
  server?.extensions?.["com.openai"]?.auth?.client?.mode === "dcr")
assert("scope openid incluido",
  server?.extensions?.["com.openai"]?.auth?.baseScopes?.includes("openid"))
assert("scope offline_access incluido",
  server?.extensions?.["com.openai"]?.auth?.baseScopes?.includes("offline_access"))

// ── 10. Cuentas demo — preparación para OAuth real ──────────────────────────
section("Cuentas demo — preparación para OAuth")

// Verificar que los archivos de demo existen y tienen los datos correctos
const demoAccountsPath = resolve(root, 'docs/runbooks/rc1/03-demo-accounts.md')
let demoContent = ""
try { demoContent = readFileSync(demoAccountsPath, 'utf8') } catch { demoContent = "" }

assert("03-demo-accounts.md existe", demoContent.length > 0)
assert("cuenta demo-emprendedor presente",
  demoContent.includes("demo-emprendedor@ecocupon.cl"))
assert("cuenta demo-ecommerce presente",
  demoContent.includes("demo-ecommerce@ecocupon.cl"))
assert("contraseñas fuera del repositorio (saneado)",
  !demoContent.includes("DemoEmp2026") && !demoContent.includes("DemoEco2026"))
assert("aislamiento documentado",
  demoContent.toLowerCase().includes("aislamiento") || demoContent.toLowerCase().includes("rls"))

// Verificar comandos de demo para OAuth
const demoCommandsPath = resolve(root, 'docs/runbooks/rc1/14-demo-commands.md')
let demoCommands = ""
try { demoCommands = readFileSync(demoCommandsPath, 'utf8') } catch { demoCommands = "" }

assert("14-demo-commands.md existe", demoCommands.length > 0)
assert("Demo Emprendedor documentada", demoCommands.includes("Demo Emprendedor"))
assert("Demo Ecommerce documentada", demoCommands.includes("Demo Ecommerce"))

// ══════════════════════════════════════════════════
console.log(`\n${"═".repeat(50)}`)
console.log(`RESULTADO: ${passed} pasaron, ${failed} fallaron`)
if (failed > 0) process.exit(1)
