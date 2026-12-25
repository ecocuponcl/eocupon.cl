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
import { randomUUID } from "node:crypto"

export const VIDEO_MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const VIDEO_BUCKET = "creative-private"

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
  if (!key || !auth || auth !== "Bearer " + key) fail(401)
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

  // Rechaza si ya hay un job activo para este cupón
  const { data: active } = await db
    .from("video_jobs")
    .select("id, status")
    .eq("owner_id", ownerId)
    .eq("coupon_id", couponId)
    .in("status", ["queued", "running"])
    .maybeSingle()
  if (active) {
    throw Response.json(
      { error: "Ya hay un trabajo en curso para este cupón", jobId: active.id },
      { status: 409 }
    )
  }

  const jobId = randomUUID()
  const image_b64 = imageBuffer ? imageBuffer.toString("base64") : null

  const { data: job, error } = await db
    .from("video_jobs")
    .insert({
      id: jobId,
      owner_id: ownerId,
      coupon_id: couponId,
      prompt: prompt.slice(0, 500),
      image_b64,
      params: {
        size: params.size ?? "1280*704",
        num_frames: params.num_frames ?? 65,
        fps: params.fps ?? 24,
      },
      status: "queued",
    })
    .select()
    .single()

  if (error || !job) fail(503)
  return job as VideoJob
}

/**
 * Devuelve el siguiente job en cola y lo marca como running.
 * El notebook llama a esto en su loop de polling.
 */
export async function claimNextVideoJob(workerId: string): Promise<VideoJob | null> {
  const db = createAdminClient()
  if (!db) return null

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
 * Marca el job como done y guarda la ruta del MP4 ya subido al bucket.
 * El notebook llama a esto después de subir el MP4 con la service_role key.
 */
export async function completeVideoJob(
  jobId: string,
  workerId: string,
  videoPath: string
): Promise<void> {
  const db = createAdminClient()
  if (!db) fail(503)

  const { error } = await db
    .from("video_jobs")
    .update({
      status: "done",
      video_path: videoPath,
      finished_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    .eq("worker_id", workerId)
    .eq("status", "running")

  if (error) fail(503)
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

  await db
    .from("video_jobs")
    .update({
      status: "failed",
      error_msg: errorMsg.slice(0, 500),
      finished_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    .eq("worker_id", workerId)
    .eq("status", "running")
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
