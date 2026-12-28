/**
 * API de video Wan 2.2 para Creative.
 *
 * Rutas del dashboard (autenticación por sesión de usuario):
 *   POST /api/creative/video               → crea job { prompt, couponId, params? }
 *   GET  /api/creative/video/:id           → estado del job
 *   GET  /api/creative/video/:id/stream    → signed URL del MP4 (redirect)
 *
 * Rutas del worker/notebook (autenticación por VIDEO_WORKER_KEY):
 *   GET  /api/creative/video/next          → toma el siguiente job en cola
 *   POST /api/creative/video/:id/done      → { videoPath } — marca done
 *   POST /api/creative/video/:id/fail      → { error } — marca failed
 */

import { createClient } from "@/lib/supabase/server"
import {
  VIDEO_MAX_IMAGE_BYTES,
  createVideoJob,
  claimNextVideoJob,
  completeVideoJob,
  failVideoJob,
  getVideoJob,
  getVideoSignedUrl,
  recordWorkerHeartbeat,
  verifyWorkerKey,
  prepareVideoUpload,
  uploadVideoFile,
  type VideoParams,
} from "@/lib/creative/video-jobs"

export const maxDuration = 30

function fail(status: number, error = "Recurso no disponible"): never {
  throw Response.json({ error }, { status })
}

async function handle(req: Request, context: { params: Promise<{ path?: string[] }> }) {
  const path = (await context.params).path ?? []
  const [seg0, seg1] = path
  const post = req.method === "POST"
  const get = req.method === "GET"

  // ── Feature flag ──────────────────────────────────────────────────────────
  if (process.env.VIDEO_ENABLED !== "true") fail(404)
  if (!process.env.VIDEO_WORKER_KEY || !Number.isSafeInteger(Number(process.env.VIDEO_MONTHLY_LIMIT)) || Number(process.env.VIDEO_MONTHLY_LIMIT) < 1) fail(503, "El servicio de video todavía no está configurado")

  // ── CSRF básico para todas las rutas de sesión ─────────────────────────────
  const isWorkerRoute =
    (get && seg0 === "next") ||
    (post && seg0 === "heartbeat") ||
    (post && seg0 && (seg1 === "done" || seg1 === "fail" || seg1 === "upload"))
  if (!isWorkerRoute && post && req.headers.get("origin") !== new URL(req.url).origin) {
    fail(403)
  }

  // ── Rutas del worker (autenticadas por VIDEO_WORKER_KEY) ───────────────────

  // POST /api/creative/video/heartbeat — latido de worker activo
  if (post && seg0 === "heartbeat" && !seg1) {
    verifyWorkerKey(req)
    const workerId = req.headers.get("x-worker-id")
    if (!workerId || workerId.length > 128) fail(400, "Identificador de trabajador inválido")
    await recordWorkerHeartbeat(workerId)
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } })
  }

  // GET /api/creative/video/next — el worker renueva su latido al consultar
  if (get && seg0 === "next") {
    verifyWorkerKey(req)
    const workerId = req.headers.get("x-worker-id")
    if (!workerId || workerId.length > 128) fail(400, "Identificador de trabajador inválido")
    await recordWorkerHeartbeat(workerId)
    const job = await claimNextVideoJob(workerId)
    if (!job) return new Response(null, { status: 204 })
    // Nunca devuelve image_b64 vacío — lo suprimimos si es null para ahorrar payload
    const { image_b64, ...rest } = job
    try {
      const upload = await prepareVideoUpload(job)
      return Response.json({ job: rest, image_b64: image_b64 ?? null, upload }, { headers: { "Cache-Control": "no-store" } })
    } catch (error) {
      await failVideoJob(job.id, workerId, "No se pudo preparar la subida")
      throw error
    }
  }

  // POST /api/creative/video/:id/upload — el worker entrega el MP4; el
  // servidor lo almacena con service role (la clave nunca sale del servidor).
  if (post && seg0 && seg1 === "upload") {
    verifyWorkerKey(req)
    const workerId = req.headers.get("x-worker-id")
    if (!workerId || workerId.length > 128) fail(400, "Identificador de trabajador inválido")
    const type = req.headers.get("content-type") ?? ""
    if (!type.startsWith("video/mp4")) fail(415, "Se esperaba video/mp4")
    const bytes = Buffer.from(await req.arrayBuffer())
    const videoPath = await uploadVideoFile(seg0, workerId, bytes)
    await completeVideoJob(seg0, workerId, videoPath)
    return Response.json({ ok: true, videoPath })
  }

  // POST /api/creative/video/:id/done
  if (post && seg0 && seg1 === "done") {
    verifyWorkerKey(req)
    const workerId = req.headers.get("x-worker-id")
    if (!workerId || workerId.length > 128) fail(400, "Identificador de trabajador inválido")
    const { videoPath } = await req.json()
    if (!videoPath || typeof videoPath !== "string") fail(400)
    await completeVideoJob(seg0, workerId, videoPath)
    return Response.json({ ok: true })
  }

  // POST /api/creative/video/:id/fail
  if (post && seg0 && seg1 === "fail") {
    verifyWorkerKey(req)
    const workerId = req.headers.get("x-worker-id")
    if (!workerId || workerId.length > 128) fail(400, "Identificador de trabajador inválido")
    const { error: errorMsg } = await req.json()
    await failVideoJob(seg0, workerId, String(errorMsg ?? "unknown error"))
    return Response.json({ ok: true })
  }

  // ── Rutas del dashboard (autenticadas por sesión) ──────────────────────────

  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) fail(401)
  const ownerId = user.id

  // POST /api/creative/video — crear job
  if (post && !seg0) {
    const contentType = req.headers.get("content-type") ?? ""

    let prompt: string
    let couponId: string
    let params: VideoParams = {}
    let imageBuffer: Buffer | null = null

    if (contentType.includes("multipart/form-data")) {
      // Acepta imagen como parte del formulario
      const form = await req.formData()
      prompt = String(form.get("prompt") ?? "")
      couponId = String(form.get("couponId") ?? "")
      const raw = form.get("params")
      if (raw) { try { params = JSON.parse(String(raw)) } catch { fail(400, "Parámetros inválidos") } }
      const file = form.get("image") as File | null
      if (file) {
        if (file.size > VIDEO_MAX_IMAGE_BYTES) fail(413)
        imageBuffer = Buffer.from(await file.arrayBuffer())
      }
    } else {
      // JSON con imagen opcional en base64
      const body = await req.json().catch(() => null)
      if (!body || typeof body !== "object" || Array.isArray(body)) fail(400)
      prompt = String(body.prompt ?? "")
      couponId = String(body.couponId ?? "")
      params = body.params ?? {}
      if (body.image_b64) {
        const decoded = Buffer.from(body.image_b64, "base64")
        if (decoded.byteLength > VIDEO_MAX_IMAGE_BYTES) fail(413)
        imageBuffer = decoded
      }
    }

    if (!prompt?.trim()) fail(400, "El prompt es obligatorio")
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(couponId)) fail(400, "Selecciona un cupón válido")
    if (prompt.length > 500) fail(400, "El texto debe tener hasta 500 caracteres")

    const job = await createVideoJob(ownerId, couponId, prompt, imageBuffer, params)
    return Response.json({ jobId: job.id, status: job.status }, { status: 201 })
  }

  // GET /api/creative/video/:id — estado
  if (get && seg0 && !seg1) {
    const job = await getVideoJob(seg0, ownerId)
    return Response.json({
      jobId: job.id,
      status: job.status,
      error: job.error_msg,
      createdAt: job.created_at,
      startedAt: job.started_at,
      finishedAt: job.finished_at,
      hasVideo: job.status === "done",
    })
  }

  // GET /api/creative/video/:id/stream — redirige a signed URL del MP4
  if (get && seg0 && seg1 === "stream") {
    const url = await getVideoSignedUrl(seg0, ownerId)
    return Response.redirect(url, 302)
  }

  fail(404)
}

async function safeHandle(req: Request, context: { params: Promise<{ path?: string[] }> }) {
  try {
    return await handle(req, context)
  } catch (e) {
    if (e instanceof Response) return e
    console.error("[video-api]", e)
    return Response.json({ error: "No se pudo completar la solicitud" }, { status: 503 })
  }
}

export { safeHandle as GET, safeHandle as POST }
