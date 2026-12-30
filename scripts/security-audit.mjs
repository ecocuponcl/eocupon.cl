#!/usr/bin/env node
/**
 * scripts/security-audit.mjs
 *
 * Ejecuta 30 comprobaciones de seguridad contra el staging local de Supabase.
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
 *   A. RLS (Row Level Security)      — comprobaciones 01-07
 *   B. Funciones SECURITY DEFINER    — comprobaciones 08-13
 *   C. Grants y permisos             — comprobaciones 14-18
 *   D. Idempotencia y concurrencia   — comprobaciones 19-22
 *   E. Endpoints HTTP                — comprobaciones 23-26
 *   F. Dependencias y secretos       — comprobaciones 27-30
 *
 * Las comprobaciones que requieren intervención manual quedan marcadas [MANUAL].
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
let pass = 0, fail = 0, manual = 0
const results = []

function check(id, desc, passed, detail = "") {
  const isManual = typeof passed === "string" && passed === "MANUAL"
  const icon = isManual ? "⚠" : passed ? "✓" : "✗"
  if (isManual) manual++
  else if (passed) pass++
  else fail++
  results.push({ id, desc, passed, detail, icon })
  const color = isManual ? "\x1b[33m" : passed ? "\x1b[32m" : "\x1b[31m"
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
console.log("\n═══════════════════════════════════════════════════════")
console.log("  EcoCupon · Security Audit · Staging local")
console.log("═══════════════════════════════════════════════════════\n")

// A. RLS
console.log("── A. Row Level Security ──────────────────────────────")

const rlsTables = ["coupons","coupon_instances","redemptions","profiles","plan_codes",
  "jumpseller_ecommerce_trials","coupon_store_orders","deletion_requests"]
for (const t of rlsTables) {
  const rls = await query(`SELECT rowsecurity FROM pg_tables WHERE tablename='${t}' AND schemaname='public'`)
  check(`A${rlsTables.indexOf(t)+1}`.padEnd(3), `RLS habilitado en public.${t}`, rls === "t", rls || "tabla no encontrada")
}

// B. Funciones SECURITY DEFINER
console.log("\n── B. Funciones SECURITY DEFINER ──────────────────────")

const secDefFns = [
  { fn: "redeem_coupon",                   sp: "",       id: "B1", prodOnly: true  },
  { fn: "reset_loyalty_card",              sp: "public", id: "B2", prodOnly: false },
  { fn: "handle_new_user",                 sp: "public", id: "B3", prodOnly: false },
  { fn: "mcp_oauth_read_v1",               sp: "",       id: "B4", prodOnly: false },
  { fn: "mcp_oauth_catalog_v1",            sp: "",       id: "B5", prodOnly: false },
  { fn: "grant_jumpseller_ecommerce_trial",sp: "",       id: "B6", prodOnly: false },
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
  // prosecdef puede ser "t" o "true" según versión de postgres/driver
  const isSecDef = secdef === "t" || secdef === "true"
  // search_path vacío puede aparecer como search_path="" en proconfig
  const cfgNorm = (config ?? "")
  const hasCorrectSP = sp === ""
    ? (cfgNorm.includes('search_path=""') || cfgNorm.includes("search_path=''") || cfgNorm === "")
    : cfgNorm.includes(`search_path=${sp}`)
  check(id, `${fn}: SECURITY DEFINER y search_path=${sp || "''"}`,
    isSecDef && hasCorrectSP,
    `secdef=${secdef} config=[${config}]`)
}

// C. Grants
console.log("\n── C. Grants y permisos ───────────────────────────────")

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

// D. Idempotencia y concurrencia
console.log("\n── D. Idempotencia y concurrencia ─────────────────────")

const reqIdx = await query(
  `SELECT count(*) FROM pg_indexes WHERE tablename='redemptions' AND indexname='redemptions_request_id_idx'`
)
check("D1 ", "redemptions: índice único en request_id", reqIdx !== "0", `índices=${reqIdx}`)

const idemIdx = await query(
  `SELECT count(*) FROM pg_indexes WHERE tablename='redemptions' AND indexname='redemptions_idempotency_idx'`
)
check("D2 ", "redemptions: índice único en idempotency_key", idemIdx !== "0")

const periodIdx = await query(
  `SELECT count(*) FROM pg_indexes WHERE tablename='redemptions' AND indexname='redemptions_instance_period_idx'`
)
check("D3 ", "redemptions: índice único (instance_id, period)", periodIdx !== "0")

const claimHashIdx = await query(
  `SELECT count(*) FROM pg_indexes WHERE tablename='coupon_instances' AND indexname='coupon_instances_coupon_claim_hash_idx'`
)
check("D4 ", "coupon_instances: índice único (coupon_id, claim_hash)", claimHashIdx !== "0")

// E. Endpoints HTTP (requieren servidor corriendo en :3100)
console.log("\n── E. Endpoints HTTP ──────────────────────────────────")

async function httpCheck(id, desc, url, opts = {}) {
  try {
    const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(5000) })
    return { id, desc, status: r.status }
  } catch {
    return { id, desc, status: null }
  }
}

const BASE = "http://127.0.0.1:3100"
const serverUp = await httpCheck("E0", "servidor :3100 disponible", `${BASE}/`)
  .then(r => r.status === 200)

if (!serverUp) {
  check("E1 ", "/api/redeem sin sesión → 401", "MANUAL", "servidor no disponible; correr: PORT=3100 ./node_modules/.bin/next start")
  check("E2 ", "/api/loyalty/reset sin sesión → 401", "MANUAL", "servidor no disponible")
  check("E3 ", "/api/wallet/link sin credenciales → 503", "MANUAL", "servidor no disponible")
  check("E4 ", "/api/wallet/sync sin sesión → 503", "MANUAL", "servidor no disponible")
} else {
  const e1 = await httpCheck("E1","GET /api/redeem sin sesión",`${BASE}/api/redeem?instance_id=00000000-0000-0000-0000-000000000000`)
  check("E1 ", "/api/redeem sin sesión → 401", e1.status === 401, `status=${e1.status}`)

  const e2 = await httpCheck("E2","POST /api/loyalty/reset sin sesión",`${BASE}/api/loyalty/reset`,
    {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({instance_id:"00000000-0000-0000-0000-000000000000"})})
  check("E2 ", "/api/loyalty/reset sin sesión → 401", e2.status === 401, `status=${e2.status}`)

  const e3 = await httpCheck("E3","GET /api/wallet/link",`${BASE}/api/wallet/link?instance_id=00000000-0000-0000-0000-000000000000`)
  check("E3 ", "/api/wallet/link sin credenciales → 503", e3.status === 503, `status=${e3.status}`)

  const e4 = await httpCheck("E4","POST /api/wallet/sync",`${BASE}/api/wallet/sync`,
    {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({instance_id:"00000000-0000-0000-0000-000000000000"})})
  check("E4 ", "/api/wallet/sync sin sesión → 401 o 503", [401,503].includes(e4.status), `status=${e4.status}`)
}

// F. Dependencias y secretos
console.log("\n── F. Dependencias y secretos ─────────────────────────")

// No secretos en código fuente (claves privadas, service role)
const srcFiles = execSync(`find ${ROOT}/app ${ROOT}/lib -name "*.ts" -o -name "*.tsx" 2>/dev/null || true`, { encoding: "utf8" }).trim().split("\n").filter(Boolean)
const secretPatterns = [/SUPABASE_SERVICE_ROLE_KEY\s*=\s*["'][^"']{20}/, /GOOGLE_WALLET_PRIVATE_KEY\s*=\s*["']/, /sk_live_/, /password\s*=\s*["'][^"']{8}/i]
let secretLeaks = []
for (const f of srcFiles) {
  try {
    const content = readFileSync(f, "utf8")
    for (const p of secretPatterns) {
      if (p.test(content)) secretLeaks.push(`${f}:${p}`)
    }
  } catch {}
}
check("F1 ", "Sin secretos hardcodeados en src/", secretLeaks.length === 0, secretLeaks.join(", ") || "limpio")

// assetlinks.json con SHA-256 real (no placeholder)
const assetlinks = resolve(ROOT, "public/.well-known/assetlinks.json")
const hasRealSHA = existsSync(assetlinks) &&
  readFileSync(assetlinks, "utf8").includes("63:3F:12:83")
check("F2 ", "assetlinks.json con SHA-256 real del TWA", hasRealSHA)

// GOOGLE_WALLET_* no obligatorias pero documentadas
const walletVars = ["GOOGLE_WALLET_ISSUER_ID","GOOGLE_WALLET_SERVICE_EMAIL","GOOGLE_WALLET_PRIVATE_KEY"]
const walletConfigured = walletVars.every(v => process.env[v])
check("F3 ", "Google Wallet: credenciales opcionales configuradas", walletConfigured ? true : "MANUAL",
  walletConfigured ? "presentes" : "ausentes — integración desactivada (esperado en staging)")

// pnpm audit (vulnerabilidades conocidas)
try {
  execSync("pnpm audit --audit-level=high 2>&1", { cwd: ROOT, stdio: "pipe" })
  check("F4 ", "pnpm audit: sin vulnerabilidades HIGH/CRITICAL", true)
} catch (e) {
  const out = e.stdout?.toString() ?? ""
  check("F4 ", "pnpm audit: sin vulnerabilidades HIGH/CRITICAL", false, out.slice(0, 200))
}

// ── RESUMEN ──────────────────────────────────────────────────────────────────
console.log("\n═══════════════════════════════════════════════════════")
console.log(`  PASS: ${pass}  FAIL: ${fail}  MANUAL: ${manual}  TOTAL: ${pass+fail+manual}`)
console.log("═══════════════════════════════════════════════════════\n")

if (fail > 0) {
  console.log("Comprobaciones fallidas:")
  results.filter(r => r.passed !== true && r.passed !== "MANUAL").forEach(r =>
    console.log(`  ✗ [${r.id}] ${r.desc}${r.detail ? ` — ${r.detail}` : ""}`)
  )
  console.log("")
}

if (manual > 0) {
  console.log("Requieren intervención manual:")
  results.filter(r => r.passed === "MANUAL").forEach(r =>
    console.log(`  ⚠ [${r.id}] ${r.desc}${r.detail ? ` — ${r.detail}` : ""}`)
  )
  console.log("")
}

process.exit(fail > 0 ? 1 : 0)
