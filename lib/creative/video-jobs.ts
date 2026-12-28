/**
 * Servicio de trabajos de video Wan 2.2.
 *
 * Separa completamente la lógica de video de la generación de imágenes existente.
 * El notebook de Kaggle interactúa con esta API mediante:
 *   - GET  /api/creative/video/next    → toma el siguiente job en cola
 *   - POST /api/creative/video/:id/done  → sube el MP4 y marca done
 *   - POST /api/creative/video/:id/fail  → registra error
 *
 * El dashboard interactúa mediante:
 *   - POST /api/creative/video         → crea un nuevo job
 *   - GET  /api/creative/video/:id     → consulta estado
 *   - GET  /api/creative/video/:id/stream → descarga el MP4
 */

import { createAdminClient } from "@/lib/supabase/admin"
import { offerFields } from "./offer"
import { timingSafeEqual } from "node:crypto"

export const VIDEO_MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const VIDEO_BUCKET = "creative-private"
/** Ventana máxima sin latidos para considerar vivo a un worker. */
export const VIDEO_WORKER_ALIVE_SECONDS = 180

/** Tipos de estado del job */
export type VideoJobStatus = "queued" | "running" | "done" | "failed"

export interface VideoJob {
  id: string
  owner_id: string
  coupon_id: string
  prompt: string
  image_b64: string | null
  params: Record<string, unknown>
  status: VideoJobStatus
  video_path: string | null
  error_msg: string | null
  worker_id: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
}

/** Parámetros de generación con valores por defecto seguros para T4×2 */
export interface VideoParams {
  /** Resolución del video. Por defecto 1280×704 (720p widescreen) */
  size?: string
  /** Número de frames a generar. Por defecto 65 (~2.7 s a 24 fps) */
  num_frames?: number
  /** FPS del video de salida. Por defecto 24 */
  fps?: number
}

function fail(status: number, error = "Recurso no disponible"): never {
  throw Response.json({ error }, { status })
}

/** Verifica la clave de trabajador compartida entre Ecocupon y el notebook */
export function verifyWorkerKey(req: Request) {
  const auth = req.headers.get("authorization")
  const key = process.env.VIDEO_WORKER_KEY
  if (!key || !auth) fail(401)
  const expected = Buffer.from("Bearer " + key)
  const actual = Buffer.from(auth)
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) fail(401)
}

/** Registra un latido del worker. Sin latidos recientes no se aceptan trabajos. */
export async function recordWorkerHeartbeat(workerId: string): Promise<void> {
  const db = createAdminClient()
  if (!db) fail(503)
  const { error } = await db.from("video_worker_heartbeats")
    .upsert({ worker_id: workerId, last_seen: new Date().toISOString() })
  if (error) fail(503, "No se pudo registrar el latido del worker")
}

/** Libera trabajos huérfanos: en ejecución sin reportes o en cola sin worker. */
export async function sweepStaleVideoJobs(): Promise<number> {
  const db = createAdminClient()
  if (!db) return 0
  const { data, error } = await db.rpc("sweep_stale_video_jobs_v1")
  if (error || typeof data !== "number") return 0
  return data
}

/** Indica si existe un worker operativo reportando latidos. */
export async function videoWorkerAlive(): Promise<boolean> {
  const db = createAdminClient()
  if (!db) return false
  const { data } = await db.rpc("video_worker_alive_v1", { max_age_seconds: VIDEO_WORKER_ALIVE_SECONDS })
  return data === true
}

/**
 * Crea un nuevo job de video.
 * Solo acepta un job activo (queued o running) por cupón a la vez.
 */
export async function createVideoJob(
  ownerId: string,
  couponId: string,
  prompt: string,
  imageBuffer: Buffer | null,
  params: VideoParams
): Promise<VideoJob> {
  const db = createAdminClient()
  if (!db) fail(503)

  // Verifica que el cupón le pertenezca al usuario
  const { data: coupon } = await db
    .from("coupons")
    .select(offerFields)
    .eq("id", couponId)
    .eq("user_id", ownerId)
    .maybeSingle()
  if (!coupon) fail(404)

  // Limitar parámetros a la configuración comprobada del worker.
  if (!params || typeof params !== "object" || Array.isArray(params)) fail(400, "Parámetros inválidos")
  const VALID_VIDEO_SIZES = ["1280*704", "1080*1920"]
  if (params.size !== undefined && !VALID_VIDEO_SIZES.includes(params.size)) fail(400, "Resolución no admitida")
  if (params.num_frames !== undefined && ![65, 97, 300].includes(params.num_frames)) fail(400, "Cantidad de fotogramas no admitida")
  if (params.fps !== undefined && params.fps !== 24 && params.fps !== 25) fail(400, "FPS no admitidos")
  const cap = Number(process.env.VIDEO_MONTHLY_LIMIT)
  if (!Number.isSafeInteger(cap) || cap < 1 || cap > 10) fail(503, "Cuota de video sin configurar")

  // Sin un worker operativo no se encola nada: el comercio recibe un error
  // claro en lugar de un trabajo pendiente indefinidamente.
  await sweepStaleVideoJobs()
  if (!(await videoWorkerAlive()))
    fail(503, "El servicio de video está detenido. Vuelve a intentarlo más tarde.")

  const { data: result, error } = await db.rpc("reserve_video_job_v1", {
    p_owner: ownerId, p_coupon: couponId, p_prompt: prompt,
    p_image: imageBuffer ? imageBuffer.toString("base64") : null,
    p_params: { size: params.size ?? "1080*1920", num_frames: params.num_frames ?? 300, fps: params.fps ?? 25 },
    p_cap: cap,
  })
  if (error || !result) fail(503)
  if (result.error === 409) fail(409, "Ya hay un trabajo de video en curso")
  if (result.error === 429) fail(429, "Cuota mensual de video agotada")
  if (result.error) fail(404)
  return result.job as VideoJob
}

/**
 * Devuelve el siguiente job en cola y lo marca como running.
 * El notebook llama a esto en su loop de polling.
 */
export async function claimNextVideoJob(workerId: string): Promise<VideoJob | null> {
  const db = createAdminClient()
  if (!db) return null

  // Un worker vivo asume también los trabajos liberados por barridos previos.
  await sweepStaleVideoJobs()

  // Selección atómica: actualiza el primero en cola y lo devuelve
  const { data } = await db
    .from("video_jobs")
    .select("*")
    .eq("status", "queued")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle()

  if (!data) return null

  const { data: claimed } = await db
    .from("video_jobs")
    .update({ status: "running", worker_id: workerId, started_at: new Date().toISOString() })
    .eq("id", data.id)
    .eq("status", "queued") // CAS: solo toma si sigue en cola
    .select()
    .single()

  return claimed as VideoJob | null
}

/**
 * Sube el MP4 del job al bucket privado desde el servidor.
 *
 * El worker NO recibe claves de Supabase: entrega los bytes a
 * POST /api/creative/video/:id/upload autenticado con VIDEO_WORKER_KEY y es
 * este proceso (con service role en servidor) quien escribe en storage. La
 * subida firmada anónima quedó descartada: RLS la rechaza para el bucket
 * creative-private y enviar la service key al VPS expondría credenciales.
 */
export async function uploadVideoFile(
  jobId: string,
  workerId: string,
  bytes: Buffer
): Promise<string> {
  if (bytes.byteLength === 0 || bytes.byteLength > 64 * 1024 * 1024)
    fail(413, "El video excede el tamaño admitido")
  const db = createAdminClient()
  if (!db) fail(503)
  const { data: job } = await db.from("video_jobs")
    .select("owner_id").eq("id", jobId).eq("worker_id", workerId)
    .eq("status", "running").maybeSingle()
  if (!job) fail(404)
  const path = `${job.owner_id}/${jobId}/video.mp4`
  const { error } = await db.storage.from(VIDEO_BUCKET)
    .upload(path, bytes, { contentType: "video/mp4", upsert: true })
  if (error) fail(503, "No se pudo almacenar el video")
  return path
}

/**
 * Marca el job como done y guarda la ruta del MP4 ya subido al bucket.
 * Requiere que el archivo ya exista en storage (subida vía uploadVideoFile).
 */
export async function completeVideoJob(
  jobId: string,
  workerId: string,
  videoPath: string
): Promise<void> {
  const db = createAdminClient()
  if (!db) fail(503)

  const { data: job } = await db.from("video_jobs").select("owner_id").eq("id", jobId)
    .eq("worker_id", workerId).eq("status", "running").maybeSingle()
  if (!job || videoPath !== `${job.owner_id}/${jobId}/video.mp4`) fail(404)
  const { data: files, error: storageError } = await db.storage.from(VIDEO_BUCKET)
    .list(`${job.owner_id}/${jobId}`, { search: "video.mp4" })
  if (storageError || !files?.some(file => file.name === "video.mp4")) fail(409, "El video no está almacenado")

  const { data: completed, error } = await db
    .from("video_jobs")
    .update({
      status: "done",
      video_path: videoPath,
      finished_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    .eq("worker_id", workerId)
    .eq("status", "running")
    .select("id").maybeSingle()

  if (error) fail(503)
  if (!completed) fail(409, "El trabajo ya no está activo")
}

/**
 * Marca el job como failed con mensaje de error.
 */
export async function failVideoJob(
  jobId: string,
  workerId: string,
  errorMsg: string
): Promise<void> {
  const db = createAdminClient()
  if (!db) fail(503)

  const { data: failed, error } = await db
    .from("video_jobs")
    .update({
      status: "failed",
      error_msg: errorMsg.slice(0, 500),
      finished_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    .eq("worker_id", workerId)
    .eq("status", "running").select("id").maybeSingle()
  if (error) fail(503)
  if (!failed) fail(409, "El trabajo ya no está activo")
}

/**
 * Devuelve el estado actual de un job. Solo el propietario puede consultarlo.
 */
export async function getVideoJob(jobId: string, ownerId: string): Promise<VideoJob> {
  const db = createAdminClient()
  if (!db) fail(503)

  const { data } = await db
    .from("video_jobs")
    .select("id, owner_id, coupon_id, prompt, params, status, video_path, error_msg, worker_id, created_at, started_at, finished_at")
    .eq("id", jobId)
    .eq("owner_id", ownerId)
    .single()

  if (!data) fail(404)
  return data as VideoJob
}

/**
 * Genera un signed URL efímero (10 min) para que el navegador descargue el MP4.
 * No expone el path real del storage.
 */
export async function getVideoSignedUrl(jobId: string, ownerId: string): Promise<string> {
  const db = createAdminClient()
  if (!db) fail(503)

  const job = await getVideoJob(jobId, ownerId)
  if (job.status !== "done" || !job.video_path) fail(404)

  const { data, error } = await db.storage
    .from(VIDEO_BUCKET)
    .createSignedUrl(job.video_path, 600) // 10 min

  if (error || !data?.signedUrl) fail(503)
  return data.signedUrl
}

// El worker solo obtiene permiso de subida para la ruta del job que acaba de tomar.
export async function prepareVideoUpload(job: VideoJob) {
  const db = createAdminClient()
  if (!db) fail(503)
  const path = `${job.owner_id}/${job.id}/video.mp4`
  const { data, error } = await db.storage.from(VIDEO_BUCKET).createSignedUploadUrl(path)
  if (error || !data?.token) fail(503, "No se pudo autorizar la subida del video")
  const { data: offer } = await db.from("coupons")
    .select("business_name,title,discount_percentage,is_public,expires_campaign_at")
    .eq("id", job.coupon_id).eq("user_id", job.owner_id).maybeSingle()
  if (!offer) fail(404)
  const live = offer.is_public && (!offer.expires_campaign_at || Date.parse(offer.expires_campaign_at) > Date.now())
  return { path, token: data.token, offer: { business_name: offer.business_name, title: offer.title, discount_percentage: offer.discount_percentage, live } }
}
