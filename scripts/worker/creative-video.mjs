#!/usr/bin/env node
/**
 * scripts/worker/creative-video.mjs — worker de video Creative (FFmpeg).
 *
 * Recorre la cola pública de EcoCupon (/api/creative/video/next autenticado
 * con VIDEO_WORKER_KEY) y produce el MP4 vertical 1080x1920 (12 s, H.264) con:
 *   - la imagen del trabajo (foto del producto) o un fondo neutro,
 *   - barras con comercio, producto y descuento exacto del cupón,
 *   - QR real al cupón publicado (solo cuando la promoción está publicada),
 *   - marca «BORRADOR · NO PUBLICAR» cuando no lo está.
 * Después sube el MP4 al storage firmado del propio job y marca done/fail.
 *
 * Sin IA generativa ni servicios pagados: composición determinista con FFmpeg
 * y Sharp. Puede ejecutarse en cualquier host Node 22+ con FFmpeg instalado
 * (VM, contenedor o agente programado); no depende del computador de un
 * desarrollador.
 *
 * Variables requeridas:
 *   ECOCUPON_URL        URL base HTTPS de la app (preview para pruebas;
 *                        producción solo con ECOCUPON_WORKER_ALLOW_PROD=1)
 *   VIDEO_WORKER_KEY     la misma clave configurada en el servidor
 * Opcionales:
 *   WORKER_ID           identificador del worker (default: hostname+pid)
 *   FFMPEG_PATH         binario ffmpeg si no está en PATH
 *   WORKER_ONCE=1       procesa un solo trabajo y sale (útil para cron)
 *
 * El worker no usa claves de Supabase: el MP4 se entrega al servidor con
 * POST /api/creative/video/:id/upload autenticado con VIDEO_WORKER_KEY y el
 * servidor lo almacena con service role.
 */
import { execFile as execFileCb } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { hostname } from "node:os"
import { setTimeout as sleep } from "node:timers/promises"
import sharp from "sharp"
import qrcode from "qrcode"

const env = process.env
const BASE = env.ECOCUPON_URL
const KEY = env.VIDEO_WORKER_KEY
for (const [name, value] of Object.entries({ ECOCUPON_URL: BASE, VIDEO_WORKER_KEY: KEY })) {
  if (!value) { console.error("Falta la variable " + name); process.exit(2) }
}
const WORKER_ID = env.WORKER_ID || `${hostname()}-${process.pid}`
// Aislamiento: este worker no debe drenar la cola de producción por accidente.
// Producción exige opt-in explícito (ECOCUPON_WORKER_ALLOW_PROD=1) con su clave
// propia; las pruebas usan preview con VIDEO_WORKER_KEY distinto.
if (new URL(BASE).hostname === "www.ecocupon.cl" && env.ECOCUPON_WORKER_ALLOW_PROD !== "1") {
  console.error("Rechazado: ECOCUPON_URL apunta a producción. Worker de pruebas → preview.")
  process.exit(2)
}
const FFMPEG = env.FFMPEG_PATH || "ffmpeg"
const FONT = join(process.cwd(), "assets", "fonts", "DejaVuSans-Bold.ttf")
const W = 1080, H = 1920, SECONDS = 12, FPS = 25

const run = (args) => new Promise((resolve, reject) =>
  execFileCb(FFMPEG, args, { timeout: 300000 }, (err, _out, stderr) => err ? reject(Object.assign(err, { stderr })) : resolve(stderr)))

async function api(path, options = {}) {
  const res = await fetch(BASE + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + KEY,
      "x-worker-id": WORKER_ID,
      ...(options.headers ?? {}),
    },
  })
  return res
}

function esc(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
}

async function overlayPng(job, folder) {
  const offer = job.upload?.offer ?? {}
  const live = offer.live === true
  const bar = Math.max(64, Math.floor(H / 8))
  const svg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="${W}" height="${bar}" fill="#082f32" fill-opacity="0.92"/>
    <rect x="0" y="${H - bar}" width="${W}" height="${bar}" fill="#082f32" fill-opacity="0.96"/>
    <text x="40" y="${Math.floor(bar * 0.42)}" font-family="DejaVu Sans" font-weight="bold" font-size="52" fill="#ffffff" font-file="${FONT}">${esc(offer.business_name ?? "Ecocupon")}</text>
    <text x="40" y="${Math.floor(bar * 0.8)}" font-family="DejaVu Sans" font-size="44" fill="#ffffff" font-file="${FONT}">${esc((offer.title ?? "Oferta especial").slice(0, 70))}</text>
    <text x="40" y="${H - bar + Math.floor(bar * 0.45)}" font-family="DejaVu Sans" font-weight="bold" font-size="96" fill="#bef264" font-file="${FONT}">${live ? esc(offer.discount_percentage + "% de descuento") : "BORRADOR · NO PUBLICAR"}</text>
  </svg>`)
  let png = await sharp(svg).png().toBuffer()
  if (live) {
    const qr = await qrcode.toBuffer(`${BASE}/cupon/${job.coupon_id}`, { width: 420, margin: 2 })
    png = await sharp(png).composite([{ input: qr, left: W - 460, top: H - 460 }]).png().toBuffer()
  }
  const path = join(folder, "overlay.png")
  writeFileSync(path, png)
  return path
}

async function basePng(job, folder) {
  const raw = job.image_b64 ? Buffer.from(job.image_b64, "base64") : null
  let image
  if (raw) {
    image = await sharp(raw).rotate().resize(W, H, { fit: "cover" }).png().toBuffer()
  } else {
    image = await sharp({ create: { width: W, height: H, channels: 3, background: "#0e1f24" } })
      .composite([{ input: Buffer.from(`<svg width="${W}" height="${H}"><circle cx="${W / 2}" cy="${H / 2}" r="360" fill="#12333a"/></svg>`), left: 0, top: 0 }])
      .png().toBuffer()
  }
  const path = join(folder, "base.png")
  writeFileSync(path, image)
  return path
}

async function processJob(job, folder) {
  const base = await basePng(job, folder)
  const overlay = await overlayPng(job, folder)
  const raw = join(folder, "raw.mp4")
  await run(["-v", "error", "-y", "-loop", "1", "-t", String(SECONDS), "-i", base,
    "-vf", `scale=${W}:${H},zoompan=z='min(zoom+0.0006,1.15)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${W}x${H}:fps=${FPS}`,
    "-r", String(FPS), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-preset", "fast", raw])
  const out = join(folder, "ad.mp4")
  await run(["-v", "error", "-y", "-i", raw, "-i", overlay,
    "-filter_complex", "[0:v][1:v]overlay=0:0:format=auto",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-preset", "fast",
    "-movflags", "+faststart", "-t", String(SECONDS), out])

  const upload = job.upload
  const bytes = readFileSync(out)
  const res = await api(`/api/creative/video/${job.id}/upload`, {
    method: "POST",
    headers: { "Content-Type": "video/mp4", "Content-Length": String(bytes.byteLength) },
    body: bytes,
  })
  if (!res.ok) throw new Error("La subida del video falló: HTTP " + res.status)
  return upload.path
}

async function reportDone(id, videoPath) {
  // El endpoint /upload ya completa el job en servidor; este reporte es
  // tolerante a 404/409 (job ya done) para no marcar fallos espurios.
  try {
    const res = await api(`/api/creative/video/${id}/done`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoPath }),
    })
    if (!res.ok && res.status !== 404 && res.status !== 409)
      throw new Error("done rechazado: HTTP " + res.status)
  } catch (error) {
    if (!/HTTP (404|409)/.test(String(error.message))) throw error
  }
}

async function reportFail(id, message) {
  await api(`/api/creative/video/${id}/fail`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ error: message.slice(0, 400) }),
  }).catch(() => {})
}

async function tick() {
  const res = await api("/api/creative/video/next")
  if (res.status === 204) return false
  if (!res.ok) { console.error("next falló:", res.status); return true }
  const body = await res.json()
  const job = body.job
  if (!job) return false
  const folder = mkdtempSync(join(tmpdir(), "eco-video-"))
  try {
    const videoPath = await processJob({ ...job, upload: body.upload }, folder)
    await reportDone(job.id, videoPath)
    console.log("PASS", job.id, videoPath)
  } catch (error) {
    console.error("FAIL", job.id, error.message)
    await reportFail(job.id, error.message ?? "fallo del worker")
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
  return true
}

const loopId = randomUUID()
console.log("worker", WORKER_ID, "inicio", loopId)
let busy = true
while (busy) {
  busy = await tick()
  if (env.WORKER_ONCE === "1") break
  if (!busy) break
}
console.log("worker detenido")
