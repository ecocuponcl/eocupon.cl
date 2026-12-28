/**
 * Recorrido móvil (Playwright real, viewport iPhone) contra el preview, con la
 * cuenta de QA. Dos fases:
 *
 *   MODE=enqueue  — login → alta de job de video por la API del panel (cookies
 *                    de sesión del propio navegador) → imprime jobId en JSON.
 *   MODE=verify   — login → espera job done → captura pantallas móviles
 *                    (dashboard, cupón, reproducción MP4) y guarda evidencias:
 *                    PNG de piezas preview y el MP4 descargado.
 *
 * Credenciales solo por entorno (E2E_USER_*); nunca se imprimen.
 * PREVIEW_URL y COUPON_ID son obligatorios. Evidencias en
 * docs/reports/iteration-05-assets/.
 */
import { chromium } from "@playwright/test"
import { mkdirSync, writeFileSync } from "node:fs"

const MODE = process.env.MODE === "verify" ? "verify" : "enqueue"
const PREVIEW = (process.env.PREVIEW_URL ?? "").replace(/\/$/, "")
const COUPON = process.env.COUPON_ID ?? ""
const EMAIL = process.env.E2E_USER_EMAIL ?? ""
const PASSWORD = process.env.E2E_USER_PASSWORD ?? ""
if (!PREVIEW || !COUPON || !EMAIL || !PASSWORD) {
  console.error("Faltan PREVIEW_URL, COUPON_ID o credenciales QA.")
  process.exit(2)
}
const OUT = new URL("../../docs/reports/iteration-05-assets/", import.meta.url).pathname
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  locale: "es-CL",
})
const page = await context.newPage()

async function login() {
  await page.goto(PREVIEW + "/auth/login", { waitUntil: "domcontentloaded" })
  await page.fill("#email", EMAIL)
  await page.fill("#password", PASSWORD)
  await page.click("button[type=submit]")
  await page.waitForURL(/\/dashboard/, { timeout: 90000 })
}

try {
  await page.goto(PREVIEW + "/", { waitUntil: "domcontentloaded" })
  await page.screenshot({ path: OUT + "iteration-05-mobile-home.png", fullPage: false })
  await login()
  await page.screenshot({ path: OUT + "iteration-05-mobile-dashboard.png" })

  const api = (path, init) => page.evaluate(async ({ p, i }) => {
    const r = await fetch(p, i)
    return { status: r.status, body: await r.json().catch(() => null) }
  }, { p: path, i: init })

  if (MODE === "enqueue") {
    const res = await api("/api/creative/video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: "QA iter05 video",
        couponId: COUPON,
        params: { size: "1080*1920", num_frames: 300, fps: 25 },
      }),
    })
    console.log("enqueue:", JSON.stringify(res))
    writeFileSync("/tmp/video-job.json", JSON.stringify({ jobId: res.body?.jobId ?? null, status: res.body?.status ?? null, http: res.status }))
    process.exit(res.body?.jobId ? 0 : 1)
  }

  // MODE verify
  const { jobId } = JSON.parse(process.env.JOB_JSON ?? '{"jobId":null}')
  if (!jobId) { console.error("Falta JOB_JSON con jobId"); process.exit(2) }
  let status = null
  for (let i = 0; i < 90; i++) {
    const r = await api(`/api/creative/video/${jobId}`)
    status = r.body?.status ?? null
    if (status === "done" || status === "failed") break
    await page.waitForTimeout(5000)
  }
  console.log("job status:", status)
  if (status !== "done") process.exit(1)

  await page.goto(PREVIEW + "/dashboard/" + COUPON, { waitUntil: "domcontentloaded" })
  await page.screenshot({ path: OUT + "iteration-05-mobile-coupon.png", fullPage: true })

  // Piezas gráficas guardadas por MCP: preview PNG privado con cookies de sesión.
  const hist = await api(`/api/creative/history/${COUPON}`)
  const pieces = hist.body?.generations?.[0]?.pieces ?? []
  let saved = 0
  for (const [i, p] of pieces.entries()) {
    const blob = await page.evaluate(async url => {
      const r = await fetch(url)
      if (!r.ok) return null
      return Array.from(new Uint8Array(await r.arrayBuffer()))
        .reduce((acc, b) => acc + String.fromCharCode(b), "")
    }, PREVIEW + "/api/creative/pieces/" + p.id + "/preview")
    if (blob) { writeFileSync(OUT + `iteration-05-mobile-piece-${i + 1}.png`, Buffer.from(blob, "binary")); saved++ }
  }
  console.log("piezas PNG guardadas:", saved)

  // Reproducción/descarga del MP4: stream redirige a URL firmada.
  const streamPage = await context.newPage()
  const resp = await streamPage.goto(PREVIEW + `/api/creative/video/${jobId}/stream`, { waitUntil: "commit" })
  const finalUrl = streamPage.url()
  console.log("stream content-type:", resp?.headers()?.["content-type"] ?? "(n/d)")
  await streamPage.screenshot({ path: OUT + "iteration-05-mobile-video-playback.png" })
  await streamPage.close()
  const bytes = await page.evaluate(async url => {
    const r = await fetch(url)
    if (!r.ok) return null
    return Array.from(new Uint8Array(await r.arrayBuffer()))
      .reduce((acc, b) => acc + String.fromCharCode(b), "")
  }, finalUrl)
  if (bytes) {
    const buf = Buffer.from(bytes, "binary")
    writeFileSync(OUT + "iteration-05-mobile-video.mp4", buf)
    console.log("mp4 bytes:", buf.byteLength)
  } else {
    console.error("no se pudo descargar el MP4 desde la URL firmada")
    process.exit(1)
  }
} finally {
  await browser.close()
}
