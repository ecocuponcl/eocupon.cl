/**
 * Recorrido funcional REAL del MCP remoto privado (/api/mcp/coupons) desde un
 * cliente autorizado: sesión Supabase por contraseña (token nunca se imprime)
 * y ejecución de lectura + Creative completa (upload → generate compose →
 * preview → save → history → revoke) con assertions sobre el contrato.
 *
 * Aislamiento de pruebas:
 *   - BASE_URL es obligatoria y NO puede ser producción (www.ecocupon.cl)
 *     salvo ECOCUPON_ALLOW_PROD_TESTS=1 explícito.
 *   - La cuenta usada es la de QA (E2E_USER_EMAIL), no un cliente de pago.
 *   - Los cupones creados son borradores privados con código QA5MCP-*.
 *
 * Uso:
 *   BASE_URL=https://ecocupon-xxxx-ecocupon.vercel.app \
 *   E2E_USER_EMAIL=... E2E_USER_PASSWORD=... \
 *   NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
 *   node scripts/test-mcp-remote-functional.mjs
 */
const BASE_URL = (process.env.BASE_URL ?? "").replace(/\/$/, "")
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const SB_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""
const EMAIL = process.env.E2E_USER_EMAIL ?? ""
const PASSWORD = process.env.E2E_USER_PASSWORD ?? ""

if (!BASE_URL || !SB_URL || !SB_ANON || !EMAIL || !PASSWORD) {
  console.error("Faltan BASE_URL, credenciales QA (E2E_USER_*) o claves públicas de Supabase.")
  process.exit(2)
}
const host = new URL(BASE_URL).hostname
if (host === "www.ecocupon.cl" && process.env.ECOCUPON_ALLOW_PROD_TESTS !== "1") {
  console.error("Rechazado: BASE_URL apunta a producción. Las pruebas funcionales van contra preview.")
  process.exit(2)
}

let token = ""
let passed = 0, failed = 0
const assert = (label, cond, detail = "") => {
  if (cond) { console.log("  PASS", label); passed++ }
  else { console.error("  FAIL", label, detail || ""); failed++ }
}
const section = (t) => console.log("\n── " + t)

async function rpc(method, params, auth = true) {
  const res = await fetch(BASE_URL + "/api/mcp/coupons", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(auth ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: Math.floor(Math.random() * 1e9), method, params }),
  })
  const json = await res.json().catch(() => null)
  return { status: res.status, json }
}
async function call(name, args) {
  return rpc("tools/call", { name, arguments: args })
}
const payload = (r) => r.json?.result?.structuredContent ?? null
const errText = (r) => r.json?.result?.content?.[0]?.text ?? ""

// ── Sesión QA (password grant; el token permanece en memoria) ──────────────
section("Sesión autorizada del cliente remoto")
{
  const res = await fetch(SB_URL + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: SB_ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  })
  const json = await res.json().catch(() => null)
  if (!res.ok || !json?.access_token) {
    console.error("No se pudo iniciar sesión QA:", res.status)
    process.exit(2)
  }
  token = json.access_token
  assert("login QA obtenido (token no impreso)", token.length > 20)
}

// ── tools/list: catálogo remoto completo ───────────────────────────────────
section("tools/list — 20 operaciones únicas")
let toolNames = []
{
  const r = await rpc("tools/list", {}, false)
  toolNames = (r.json?.result?.tools ?? []).map(t => t.name)
  assert("tools/list sin token responde", r.status === 200)
  assert("exactamente 20 herramientas", toolNames.length === 20, `got ${toolNames.length}`)
  const expected = [
    "get_account", "list_coupons", "get_coupon", "get_coupon_metrics",
    "get_creative_assets", "get_creative_history", "create_coupon",
    "link_jumpseller_product", "list_catalog", "get_balance", "upload_photo",
    "create_photo_reference", "register_import", "import_photo",
    "generate_creative", "get_creative", "preview_creative", "save_creative",
    "share_creative", "revoke_creative",
  ]
  for (const name of expected)
    assert("declarada " + name, toolNames.includes(name))
  assert("sin duplicados", new Set(toolNames).size === toolNames.length)
  assert("ninguna herramienta de video expuesta",
    !toolNames.some(n => n.includes("video")))
}

// ── get_account: plan, banderas honestas ────────────────────────────────────
section("get_account — identidad y plan del comercio QA")
{
  const r = await call("get_account", {})
  const p = payload(r)
  assert("get_account responde", r.status === 200 && !!p && !r.json.result.isError)
  assert("business_name presente", typeof p.business_name === "string")
  assert("plan_effective informado", typeof p.plan_effective === "string")
  console.log("  info · plan QA:", p.plan_effective, "· saldo inicial:", (await call("get_balance", {})).json?.result?.structuredContent?.remaining)
  if ((p.plan_effective ?? "") === "free") {
    console.error("La cuenta QA no tiene plan suficiente para Creative: eleva su plan (trial) antes de repetir el recorrido.")
    process.exit(3)
  }
  assert("generation_via_mcp true en preview con Creative activo",
    p.creative?.generation_via_mcp === true, JSON.stringify(p.creative))
  assert("video_via_mcp false (declarado, no prometido)",
    p.creative?.video_via_mcp === false)
  assert("integrations.jumpseller informado", "connected" in (p.integrations?.jumpseller ?? {}))
}

// ── Lecturas ────────────────────────────────────────────────────────────────
section("Lecturas autenticadas")
{
  const r = await call("list_coupons", { offset: 0 })
  const p = payload(r)
  assert("list_coupons responde sin error", r.status === 200 && Array.isArray(p?.coupons))
  assert("página de hasta 25", p.coupons.length <= 25)
}

// ── Creative completa por MCP remoto ────────────────────────────────────────
section("Creative end-to-end vía MCP remoto (compose, sin IA)")
let couponId = "", pieceId = "", generationId = ""
{
  const code = "QA5MCP-" + String(Math.floor(Math.random() * 9000) + 1000)
  const create = await call("create_coupon", {
    title: "QA remoto iter05", business_name: "QA EcoCupon",
    discount_percentage: 10, coupon_code: code, is_public: false,
  })
  const cp = payload(create)
  assert("create_coupon crea borrador privado",
    create.status === 200 && cp?.id && cp?.is_public === false, errText(create))
  couponId = cp?.id ?? ""

  const bal0 = payload(await call("get_balance", {}))
  assert("get_balance responde", Number.isInteger(bal0?.remaining), JSON.stringify(bal0))

  // PNG sintético 600x600 (generado con Sharp): pasa la validación de normalize.
  const PHOTO_B64 =
    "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"
  const up = await call("upload_photo", { coupon_id: couponId, mime: "image/png", base64: PHOTO_B64 })
  const upp = payload(up)
  assert("upload_photo acepta imagen",
    up.status === 200 && !!upp?.photoId,
    `status=${up.status} result=${String(JSON.stringify(up.json?.result)).slice(0, 300)}`)
  if (!upp?.photoId) {
    console.log("Detalle upload_photo:", String(JSON.stringify(up.json)).slice(0, 500))
    console.log("Detalle create_coupon (plan):", JSON.stringify(create.json?.result?.structuredContent ?? null).slice(0, 0))
  }

  const ref = await call("create_photo_reference", { coupon_id: couponId })
  assert("create_photo_reference entrega URL firmada",
    /^https:\/\//.test(payload(ref)?.upload?.url ?? ""),
    `status=${ref.status} result=${String(JSON.stringify(ref.json?.result)).slice(0, 300)}`)
  if (!upp?.photoId) {
    console.log("Detalle upload:", String(JSON.stringify(up.json)).slice(0, 400))
    console.log("Detalle referencia:", String(JSON.stringify(ref.json)).slice(0, 400))
    console.log(`RESULTADO: ${passed} pasaron, ${failed} fallaron (cadena Creative interrumpida)`)
    process.exit(1)
  }

  const gen = await call("generate_creative", {
    photo_id: upp.photoId,
    request_id: crypto.randomUUID(),
    mode: "compose",
  })
  const gp = payload(gen)
  assert("generate_creative compose responde", gen.status === 200 && !!gp?.id, errText(gen))
  generationId = gp?.id ?? ""

  const get1 = await call("get_creative", { generation_id: generationId })
  const g1 = payload(get1)
  assert("get_creative devuelve 3 piezas",
    Array.isArray(g1?.pieces) && g1.pieces.length === 3, errText(get1))
  pieceId = g1?.pieces?.[0]?.id ?? ""

  const prev = await rpc("tools/call", { name: "preview_creative", arguments: { piece_id: pieceId } })
  const img = prev.json?.result?.content?.find(c => c.type === "image")
  assert("preview_creative devuelve imagen PNG por MCP",
    img?.mimeType === "image/png" && (img.data?.length ?? 0) > 500,
    JSON.stringify(prev.json?.result?.structuredContent ?? null))

  const bal1 = payload(await call("get_balance", {}))
  assert("saldo baja exactamente 1 tras generar",
    bal1.remaining === bal0.remaining - 1, `${bal0.remaining} → ${bal1.remaining}`)

  const save = await call("save_creative", { generation_id: generationId })
  assert("save_creative guarda los tres formatos",
    save.status === 200 && payload(save)?.pieces?.length === 3, errText(save))

  const share = await call("share_creative", { piece_id: pieceId })
  const shareText = errText(share)
  assert("share_creative es honesto con borrador no publicado",
    share.status === 200 && (/promoción esté publicada/.test(shareText) || /^https:\/\//.test(payload(share)?.url ?? "")),
    shareText)

  const rev = await call("revoke_creative", { piece_id: pieceId })
  assert("revoke_creative responde ok",
    rev.status === 200 && payload(rev)?.ok === true, errText(rev))

  const hist = await call("get_creative_history", { coupon_id: couponId })
  const hp = payload(hist)
  const histGen = (hp?.generations ?? []).find(g => g.id === generationId)
  assert("get_creative_history registra la generación", !!histGen, JSON.stringify(hp?.generations?.map(g=>g.id)))
  assert("historial expone preview_url de la pieza",
    (histGen?.pieces ?? []).some(p => String(p.preview_url ?? "").includes("/api/creative/pieces/")))

  const detail = await call("get_coupon", { coupon_id: couponId })
  const dp = payload(detail)
  assert("get_coupon refleja el estado del descuento en tienda",
    dp?.store_discount_state === "pending_config" && dp?.visibility === "draft",
    String(JSON.stringify(dp)).slice(0, 200))
  const assets = await call("get_creative_assets", { coupon_id: couponId })
  const ap = payload(assets)
  assert("get_creative_assets informa texto honesto del estado",
    ap?.store_discount_state === "pending_config" &&
    typeof ap?.store_discount_status_text === "string" &&
    Array.isArray(ap?.missing),
    String(JSON.stringify(ap)).slice(0, 200))
  assert("get_creative_assets no promete share_text sin publicación",
    ap?.share_text === null && ap?.ready_to_share === false)
}

section("Resultado")
console.log(`RESULTADO: ${passed} pasaron, ${failed} fallaron`)
if (failed > 0) process.exit(1)
