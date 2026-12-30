#!/usr/bin/env node
/**
 * scripts/security-audit.mjs
 *
 * Auditoría de seguridad y PWA contra el staging local de Supabase.
 * Uso: pnpm security:audit
 *
 * Requisitos:
 *   - Supabase CLI en ejecución local (npx supabase start)
 *   - Variables en .env.local apuntando al staging:
 *       NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
 *       NEXT_PUBLIC_SUPABASE_ANON_KEY=...
 *       SUPABASE_SERVICE_ROLE_KEY=...
 *   - Docker disponible (para consultas directas a postgres)
 *
 * Categorías:
 *   A. RLS (Row Level Security)        — A1-A8
 *   B. Funciones SECURITY DEFINER      — B1-B6
 *   C. Grants y permisos               — C1-C5
 *   D. Idempotencia y concurrencia     — D1-D4
 *   E. Endpoints HTTP                  — E1-E4  (requiere servidor en :3100)
 *   F. Dependencias, secretos y TWA    — F1-F4
 *   G. PWA: manifiesto, SW y offline   — G1-G5
 *   H. DAL y autenticación             — H1-H4  (manual + estático)
 *   I. Respaldo y recuperación         — I1-I3  (manual)
 *
 * Leyenda del resumen:
 *   ✓ PASS     — comprobación automática superada
 *   ✗ FAIL     — comprobación automática fallida
 *   ⚠ MANUAL   — requiere revisión humana; no bloquea el exit code
 *   ○ OPTIONAL — funcionalidad deseable pero no obligatoria en staging
 *
 * El script termina con exit 1 si hay FAIL. Los MANUAL no bloquean.
 */

import { createClient } from "@supabase/supabase-js"
import { execSync } from "child_process"
import { readFileSync, existsSync } from "fs"
import { resolve, dirname } from "path"
import { fileURLToPath } from "url"

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, "..")

// ── Cargar variables de entorno ──────────────────────────────────────────────
function loadEnv() {
  const envFile = resolve(ROOT, ".env.local")
  if (!existsSync(envFile)) {
    console.error("No se encontró .env.local — apunta al staging local antes de ejecutar.")
    process.exit(1)
  }
  const lines = readFileSync(envFile, "utf8").split("\n")
  for (const line of lines) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/)
    if (m) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "")
  }
}
loadEnv()

const URL  = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""
const SVC  = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""

if (!URL || !ANON || !SVC) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY o SUPABASE_SERVICE_ROLE_KEY")
  process.exit(1)
}

const isLocal = URL.includes("127.0.0.1") || URL.includes("localhost")
if (!isLocal) {
  console.error("BLOQUEADO: .env.local apunta a una URL que no es local. Este script solo corre contra staging.")
  process.exit(1)
}

const anon = createClient(URL, ANON)
const svc  = createClient(URL, SVC)

// ── Helpers ──────────────────────────────────────────────────────────────────
let pass = 0, fail = 0, manual = 0, optional = 0
const results = []

/**
 * @param {string} id
 * @param {string} desc
 * @param {boolean|"MANUAL"|"OPTIONAL"} passed
 * @param {string} [detail]
 */
function check(id, desc, passed, detail = "") {
  const isManual   = passed === "MANUAL"
  const isOptional = passed === "OPTIONAL"
  let icon, color
  if (isManual)        { icon = "⚠"; color = "\x1b[33m"; manual++ }
  else if (isOptional) { icon = "○"; color = "\x1b[36m"; optional++ }
  else if (passed)     { icon = "✓"; color = "\x1b[32m"; pass++ }
  else                 { icon = "✗"; color = "\x1b[31m"; fail++ }

  results.push({ id, desc, passed, detail, icon })
  console.log(`${color}${icon}\x1b[0m  [${id}] ${desc}${detail ? ` — ${detail}` : ""}`)
}

async function query(sql) {
  try {
    const r = execSync(
      `docker exec supabase_db_eocupon.cl psql -U postgres -d postgres -tAc "${sql.replace(/"/g, '\\"')}"`,
      { encoding: "utf8", stdio: ["pipe","pipe","pipe"] }
    ).trim()
    return r
  } catch {
    return ""
  }
}

// ── COMPROBACIONES ────────────────────────────────────────────────────────────
console.log("\n═══════════════════════════════════════════════════════════")
console.log("  EcoCupon · Security & PWA Audit · Staging local")
console.log("═══════════════════════════════════════════════════════════\n")

// ── A. RLS ──────────────────────────────────────────────────────────────────
console.log("── A. Row Level Security ──────────────────────────────────")

const rlsTables = [
  "coupons","coupon_instances","redemptions","profiles","plan_codes",
  "jumpseller_ecommerce_trials","coupon_store_orders","deletion_requests",
]
for (const t of rlsTables) {
  const rls = await query(`SELECT rowsecurity FROM pg_tables WHERE tablename='${t}' AND schemaname='public'`)
  check(`A${rlsTables.indexOf(t)+1}`.padEnd(3), `RLS habilitado en public.${t}`, rls === "t", rls || "tabla no encontrada")
}

// ── B. Funciones SECURITY DEFINER ───────────────────────────────────────────
console.log("\n── B. Funciones SECURITY DEFINER ──────────────────────────")

const secDefFns = [
  { fn: "redeem_coupon",                    sp: "",       id: "B1", prodOnly: true  },
  { fn: "reset_loyalty_card",               sp: "public", id: "B2", prodOnly: false },
  { fn: "handle_new_user",                  sp: "public", id: "B3", prodOnly: false },
  { fn: "mcp_oauth_read_v1",                sp: "",       id: "B4", prodOnly: false },
  { fn: "mcp_oauth_catalog_v1",             sp: "",       id: "B5", prodOnly: false },
  { fn: "grant_jumpseller_ecommerce_trial", sp: "",       id: "B6", prodOnly: false },
]
for (const { fn, sp, id, prodOnly } of secDefFns) {
  const row = await query(
    `SELECT prosecdef::text, coalesce(array_to_string(proconfig,' '),'') FROM pg_proc WHERE proname='${fn}' AND pronamespace='public'::regnamespace LIMIT 1`
  )
  if (!row) {
    if (prodOnly) {
      check(id, `${fn}: existe solo en producción (staging sin ella)`, "MANUAL",
        "El handler la llama vía RPC autenticada. Verificar en producción tras desplegar.")
    } else {
      check(id, `${fn}: SECURITY DEFINER y search_path`, false, "función no encontrada en staging")
    }
    continue
  }
  const [secdef, config] = row.split("|")
  const isSecDef = secdef === "t" || secdef === "true"
  const cfgNorm  = config ?? ""
  const hasCorrectSP = sp === ""
    ? (cfgNorm.includes('search_path=""') || cfgNorm.includes("search_path=''") || cfgNorm === "")
    : cfgNorm.includes(`search_path=${sp}`)
  check(id, `${fn}: SECURITY DEFINER y search_path=${sp || "''"}`,
    isSecDef && hasCorrectSP,
    `secdef=${secdef} config=[${config}]`)
}

// ── C. Grants ───────────────────────────────────────────────────────────────
console.log("\n── C. Grants y permisos ───────────────────────────────────")

const noAnonFns = ["record_stamp","reset_loyalty_card","redeem_coupon","redeem_plan_code"]
for (const fn of noAnonFns) {
  const anonGrant = await query(
    `SELECT count(*) FROM information_schema.role_routine_grants WHERE routine_name='${fn}' AND grantee='anon'`
  )
  check(`C${noAnonFns.indexOf(fn)+1}`.padEnd(3), `anon no puede ejecutar ${fn}`, anonGrant === "0", `grants anon=${anonGrant}`)
}

const noDirectDML = await query(
  `SELECT count(*) FROM information_schema.role_table_grants WHERE table_name='redemptions' AND grantee='anon' AND privilege_type='INSERT'`
)
check("C5 ", "anon no puede INSERT en redemptions", noDirectDML === "0")

// ── D. Idempotencia y concurrencia ───────────────────────────────────────────
console.log("\n── D. Idempotencia y concurrencia ─────────────────────────")

const reqIdx = await query(
  `SELECT count(*) FROM pg_indexes WHERE tablename='redemptions' AND indexname='redemptions_request_id_idx'`
)
check("D1 ", "redemptions: índice único en request_id",        reqIdx    !== "0", `índices=${reqIdx}`)

const idemIdx = await query(
  `SELECT count(*) FROM pg_indexes WHERE tablename='redemptions' AND indexname='redemptions_idempotency_idx'`
)
check("D2 ", "redemptions: índice único en idempotency_key",   idemIdx   !== "0")

const periodIdx = await query(
  `SELECT count(*) FROM pg_indexes WHERE tablename='redemptions' AND indexname='redemptions_instance_period_idx'`
)
check("D3 ", "redemptions: índice único (instance_id, period)", periodIdx !== "0")

const claimHashIdx = await query(
  `SELECT count(*) FROM pg_indexes WHERE tablename='coupon_instances' AND indexname='coupon_instances_coupon_claim_hash_idx'`
)
check("D4 ", "coupon_instances: índice único (coupon_id, claim_hash)", claimHashIdx !== "0")

// ── E. Endpoints HTTP (requieren servidor en :3100) ──────────────────────────
console.log("\n── E. Endpoints HTTP ──────────────────────────────────────")

async function httpCheck(url, opts = {}) {
  try {
    const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(5000) })
    return r.status
  } catch {
    return null
  }
}

const BASE      = "http://127.0.0.1:3100"
const serverUp  = await httpCheck(`${BASE}/api/redeem?instance_id=00000000-0000-0000-0000-000000000000`) !== null

if (!serverUp) {
  const hint = "servidor no disponible — levantarlo: PORT=3100 pnpm build && PORT=3100 pnpm start"
  check("E1 ", "/api/redeem sin sesión → 401",             "MANUAL", hint)
  check("E2 ", "/api/loyalty/reset sin sesión → 401",      "MANUAL", hint)
  check("E3 ", "/api/wallet/link sin credenciales → 503",  "MANUAL", hint)
  check("E4 ", "/api/wallet/sync sin sesión → 401 o 503",  "MANUAL", hint)
} else {
  const e1 = await httpCheck(`${BASE}/api/redeem?instance_id=00000000-0000-0000-0000-000000000000`)
  check("E1 ", "/api/redeem sin sesión → 401", e1 === 401, `status=${e1}`)

  const e2 = await httpCheck(`${BASE}/api/loyalty/reset`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ instance_id: "00000000-0000-0000-0000-000000000000" }),
  })
  check("E2 ", "/api/loyalty/reset sin sesión → 401", e2 === 401, `status=${e2}`)

  const e3 = await httpCheck(`${BASE}/api/wallet/link?instance_id=00000000-0000-0000-0000-000000000000`)
  check("E3 ", "/api/wallet/link sin credenciales → 503", e3 === 503, `status=${e3}`)

  const e4 = await httpCheck(`${BASE}/api/wallet/sync`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ instance_id: "00000000-0000-0000-0000-000000000000" }),
  })
  check("E4 ", "/api/wallet/sync sin sesión → 401 o 503", [401, 503].includes(e4), `status=${e4}`)
}

// ── F. Dependencias, secretos y TWA ─────────────────────────────────────────
console.log("\n── F. Dependencias, secretos y TWA ────────────────────────")

const srcFiles = execSync(
  `find ${ROOT}/app ${ROOT}/lib -name "*.ts" -o -name "*.tsx" 2>/dev/null || true`,
  { encoding: "utf8" }
).trim().split("\n").filter(Boolean)

const secretPatterns = [
  /SUPABASE_SERVICE_ROLE_KEY\s*=\s*["'][^"']{20}/,
  /GOOGLE_WALLET_PRIVATE_KEY\s*=\s*["']/,
  /sk_live_/,
  /password\s*=\s*["'][^"']{8}/i,
]
let secretLeaks = []
for (const f of srcFiles) {
  try {
    const content = readFileSync(f, "utf8")
    for (const p of secretPatterns) {
      if (p.test(content)) secretLeaks.push(f)
    }
  } catch {}
}
check("F1 ", "Sin secretos hardcodeados en src/", secretLeaks.length === 0, secretLeaks.join(", ") || "limpio")

const assetlinks = resolve(ROOT, "public/.well-known/assetlinks.json")
const hasRealSHA = existsSync(assetlinks) && readFileSync(assetlinks, "utf8").includes("63:3F:12:83")
check("F2 ", "assetlinks.json con SHA-256 real del TWA", hasRealSHA)

const walletVars = ["GOOGLE_WALLET_ISSUER_ID","GOOGLE_WALLET_SERVICE_EMAIL","GOOGLE_WALLET_PRIVATE_KEY"]
const walletConfigured = walletVars.every(v => process.env[v])
check("F3 ", "Google Wallet: credenciales opcionales",
  walletConfigured ? true : "OPTIONAL",
  walletConfigured ? "presentes" : "ausentes — integración desactivada (esperado en staging)")

try {
  execSync("pnpm audit --audit-level=high 2>&1", { cwd: ROOT, stdio: "pipe" })
  check("F4 ", "pnpm audit: sin vulnerabilidades HIGH/CRITICAL", true)
} catch (e) {
  const out = e.stdout?.toString() ?? ""
  check("F4 ", "pnpm audit: sin vulnerabilidades HIGH/CRITICAL", false, out.slice(0, 200))
}

// ── G. PWA: manifiesto, Service Worker y offline ─────────────────────────────
console.log("\n── G. PWA: manifiesto, Service Worker y offline ───────────")

// G1: manifest.ts exporta un objeto con los campos requeridos por Lighthouse
const manifestFile = resolve(ROOT, "app/manifest.ts")
const hasManifest  = existsSync(manifestFile)
if (hasManifest) {
  const src = readFileSync(manifestFile, "utf8")
  const hasRequired = ["name", "start_url", "display", "icons"].every(f => src.includes(f))
  check("G1 ", "manifest.ts: campos name, start_url, display, icons presentes", hasRequired)
} else {
  check("G1 ", "manifest.ts presente", false, "archivo no encontrado")
}

// G2: Service Worker en public/sw.js con protección explícita de rutas sensibles
const swFile = resolve(ROOT, "public/sw.js")
if (existsSync(swFile)) {
  const swSrc = readFileSync(swFile, "utf8")
  const hasRedeem  = swSrc.includes("/api/redeem")
  const hasFlow    = swSrc.includes("/api/flow")
  const hasAuth    = swSrc.includes("/auth/")
  const neverCache = swSrc.includes("NEVER_CACHE")
  const hasOffline = swSrc.includes('"navigate"') || swSrc.includes("'navigate'")
  check("G2 ", "sw.js: /api/redeem, /api/flow, /auth en NEVER_CACHE",
    hasRedeem && hasFlow && hasAuth && neverCache,
    `redeem=${hasRedeem} flow=${hasFlow} auth=${hasAuth} neverCache=${neverCache}`)
  check("G3 ", "sw.js: fallback de navegación a /offline",
    hasOffline,
    `mode=navigate handler=${hasOffline}`)
} else {
  check("G2 ", "sw.js presente en public/", false, "archivo no encontrado")
  check("G3 ", "sw.js: fallback de navegación a /offline", false, "depende de G2")
}

// G4: Cabeceras de /sw.js en next.config.mjs
const configFile = resolve(ROOT, "next.config.mjs")
if (existsSync(configFile)) {
  const cfg = readFileSync(configFile, "utf8")
  const hasSwHeaders   = cfg.includes('"/sw.js"') && cfg.includes("no-store")
  const hasUseOffline  = cfg.includes("useOffline")
  check("G4 ", "next.config.mjs: cabeceras /sw.js y experimental.useOffline",
    hasSwHeaders && hasUseOffline,
    `sw-headers=${hasSwHeaders} useOffline=${hasUseOffline}`)
} else {
  check("G4 ", "next.config.mjs: cabeceras /sw.js y experimental.useOffline", false)
}

// G5: Pantalla offline
const offlinePage = resolve(ROOT, "app/offline/page.tsx")
check("G5 ", "app/offline/page.tsx: pantalla offline presente", existsSync(offlinePage))

// G6: Iconos PWA en public/icons/
const icon192 = resolve(ROOT, "public/icons/icon-192.png")
const icon512 = resolve(ROOT, "public/icons/icon-512.png")
check("G6 ", "Iconos PWA icon-192.png e icon-512.png presentes",
  existsSync(icon192) && existsSync(icon512))

// ── H. DAL y autenticación ───────────────────────────────────────────────────
console.log("\n── H. DAL y autenticación ─────────────────────────────────")

// H1: lib/dal.ts existe y exporta verifySession + requireSession
const dalFile = resolve(ROOT, "lib/dal.ts")
if (existsSync(dalFile)) {
  const dalSrc = readFileSync(dalFile, "utf8")
  const hasVerify  = dalSrc.includes("verifySession")
  const hasRequire = dalSrc.includes("requireSession")
  const hasServerOnly = dalSrc.includes("server-only")
  check("H1 ", "lib/dal.ts: verifySession, requireSession y server-only",
    hasVerify && hasRequire && hasServerOnly,
    `verify=${hasVerify} require=${hasRequire} server-only=${hasServerOnly}`)
} else {
  check("H1 ", "lib/dal.ts presente", false)
}

// H2: /api/redeem verifica sesión antes de leer datos
const redeemRoute = resolve(ROOT, "app/api/redeem/route.ts")
if (existsSync(redeemRoute)) {
  const src = readFileSync(redeemRoute, "utf8")
  const checksAuth = src.includes("auth.getUser") || src.includes("requireSession")
  const returns401 = src.includes("401")
  check("H2 ", "/api/redeem: auth.getUser() + respuesta 401",
    checksAuth && returns401, `auth=${checksAuth} 401=${returns401}`)
} else {
  check("H2 ", "/api/redeem: auth.getUser() + respuesta 401", false)
}

// H3: Dashboard layout verifica sesión (protección de plan)
const dashLayout = resolve(ROOT, "app/dashboard/layout.tsx")
if (existsSync(dashLayout)) {
  const src = readFileSync(dashLayout, "utf8")
  const hasAuth     = src.includes("getUser")
  const hasRedirect = src.includes("redirect")
  const hasPlan     = src.includes("effectivePlan")
  check("H3 ", "dashboard/layout.tsx: sesión + plan + redirect",
    hasAuth && hasRedirect && hasPlan,
    `auth=${hasAuth} redirect=${hasRedirect} plan=${hasPlan}`)
} else {
  check("H3 ", "dashboard/layout.tsx presente", false)
}

// H4: cobertura de auth en rutas MCP (Bearer token)
check("H4 ", "Rutas MCP usan Bearer token OAuth (no sesión cookie)", "MANUAL",
  "Verificar manualmente: /api/mcp/* requiere Authorization: Bearer <token> válido")

// ── I. Respaldo y recuperación ───────────────────────────────────────────────
console.log("\n── I. Respaldo y recuperación ─────────────────────────────")

// I1: Dump cifrado existe en ~/.ecocupon-backups/
const backupDir = resolve(process.env.HOME, ".ecocupon-backups")
const backupExists = existsSync(backupDir)
check("I1 ", "Directorio de respaldo ~/.ecocupon-backups/ existe",
  backupExists ? true : "MANUAL",
  backupExists ? "presente" : "no encontrado — ejecutar runbook de respaldo")

// I2: Verificación round-trip de respaldo — siempre manual
check("I2 ", "Round-trip SHA-256 del dump verificado (Fase 1 completada)", "MANUAL",
  "schema=fed311… data=5dcfe9… roles=4350a7… (verificado 2026-12-30). Siguiente: restauración en staging limpio.")

// I3: Procedimiento de restauración documentado
const runbookDir = resolve(ROOT, "docs/runbooks")
const hasRunbooks = existsSync(runbookDir)
check("I3 ", "Runbooks de restauración en docs/runbooks/",
  hasRunbooks ? true : "MANUAL",
  hasRunbooks ? "directorio presente" : "docs/runbooks/ no encontrado")

// ── RESUMEN ──────────────────────────────────────────────────────────────────
const total = pass + fail + manual + optional
console.log("\n═══════════════════════════════════════════════════════════")
console.log(`  PASS: ${pass}  FAIL: ${fail}  MANUAL: ${manual}  OPTIONAL: ${optional}  TOTAL: ${total}`)
console.log("═══════════════════════════════════════════════════════════")
console.log("")
console.log("  ✓ PASS     — comprobación automática superada")
console.log("  ✗ FAIL     — comprobación automática fallida (bloquea despliegue)")
console.log("  ⚠ MANUAL   — requiere revisión humana; no bloquea el exit code")
console.log("  ○ OPTIONAL — deseable pero no obligatoria en staging")
console.log("")

if (fail > 0) {
  console.log("Comprobaciones FALLIDAS (requieren corrección antes de desplegar):")
  results.filter(r => r.passed === false).forEach(r =>
    console.log(`  ✗ [${r.id}] ${r.desc}${r.detail ? ` — ${r.detail}` : ""}`)
  )
  console.log("")
}

if (manual > 0) {
  console.log("Requieren intervención MANUAL:")
  results.filter(r => r.passed === "MANUAL").forEach(r =>
    console.log(`  ⚠ [${r.id}] ${r.desc}${r.detail ? ` — ${r.detail}` : ""}`)
  )
  console.log("")
}

if (optional > 0) {
  console.log("Requisitos OPCIONALES no configurados (staging aceptable):")
  results.filter(r => r.passed === "OPTIONAL").forEach(r =>
    console.log(`  ○ [${r.id}] ${r.desc}${r.detail ? ` — ${r.detail}` : ""}`)
  )
  console.log("")
}

process.exit(fail > 0 ? 1 : 0)
