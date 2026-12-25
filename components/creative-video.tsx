"use client"

/**
 * Panel de generación de video con Wan 2.2.
 * Se monta dentro del Dialog existente de Creative como tab independiente.
 * No modifica ni rompe el flujo de imágenes.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"

type JobStatus = "idle" | "queued" | "running" | "done" | "failed"

interface JobState {
  jobId: string
  status: JobStatus
  error?: string | null
  createdAt?: string
  startedAt?: string | null
  finishedAt?: string | null
  hasVideo?: boolean
}

const VIDEO_API = "/api/creative/video"
const POLL_MS   = 8_000

async function call(path: string, options?: RequestInit) {
  const res = await fetch(VIDEO_API + path, options)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? "Error de conexión")
  return data
}

export function CreativeVideo({ couponId }: { couponId: string }) {
  const [prompt, setPrompt]   = useState("")
  const [file, setFile]       = useState<File>()
  const [job, setJob]         = useState<JobState>({ jobId: "", status: "idle" })
  const [busy, setBusy]       = useState(false)
  const [error, setError]     = useState("")
  const pollRef               = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const stopPoll = useCallback(() => {
    if (pollRef.current) clearTimeout(pollRef.current)
  }, [])

  // Stable ref so the recursive schedule avoids a stale-closure cycle.
  const pollStatusRef = useRef<(jobId: string) => Promise<void>>(async () => {})

  const pollStatus = useCallback(async (jobId: string) => {
    try {
      const data = await call(`/${jobId}`)
      setJob({ jobId, ...data })
      if (data.status === "done" || data.status === "failed") {
        stopPoll()
      } else {
        pollRef.current = setTimeout(() => void pollStatusRef.current(jobId), POLL_MS)
      }
    } catch {
      pollRef.current = setTimeout(() => void pollStatusRef.current(jobId), POLL_MS)
    }
  }, [stopPoll])

  useEffect(() => { pollStatusRef.current = pollStatus }, [pollStatus])

  useEffect(() => () => stopPoll(), [stopPoll])

  async function submit() {
    if (!prompt.trim()) { setError("Escribe un prompt para el video"); return }
    setError("")
    setBusy(true)
    try {
      let body: BodyInit
      let headers: Record<string, string> = {}

      if (file) {
        const form = new FormData()
        form.append("prompt", prompt)
        form.append("couponId", couponId)
        form.append("image", file)
        body = form
      } else {
        body = JSON.stringify({ prompt, couponId })
        headers["Content-Type"] = "application/json"
      }

      const result = await call("", {
        method: "POST",
        headers,
        body,
      })
      const newJob: JobState = { jobId: result.jobId, status: result.status }
      setJob(newJob)
      if (result.status !== "done" && result.status !== "failed") {
        pollRef.current = setTimeout(() => void pollStatus(result.jobId), POLL_MS)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de conexión")
    } finally {
      setBusy(false)
    }
  }

  const statusLabel: Record<JobStatus, string> = {
    idle:    "",
    queued:  "En cola…",
    running: "Generando con Wan 2.2…",
    done:    "✅ Video listo",
    failed:  "❌ Error en la generación",
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Genera un video corto con Wan 2.2 TI2V-5B. El QR de tu cupón se añade automáticamente.
        La generación tarda entre 3 y 10 minutos.
      </p>

      <label className="flex flex-col gap-1 text-sm font-medium">
        Prompt del video
        <textarea
          className="border rounded px-3 py-2 text-sm resize-none h-20 font-normal"
          placeholder="Producto sobre fondo moderno, iluminación cálida, movimiento suave, 720p cinematic…"
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          disabled={busy}
          maxLength={500}
        />
        <span className="text-xs text-muted-foreground text-right">{prompt.length}/500</span>
      </label>

      <label className="flex flex-col gap-1 text-sm font-medium">
        Imagen del producto (opcional)
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={busy}
          onChange={e => setFile(e.target.files?.[0])}
        />
        <span className="text-xs text-muted-foreground">
          Sin imagen: solo texto. Con imagen: TI2V (texto + imagen guía). Máx. 10 MiB.
        </span>
      </label>

      <Button
        disabled={busy || !prompt.trim() || (job.status === "queued" || job.status === "running")}
        onClick={() => void submit()}
      >
        {busy ? "Enviando…" : "Generar video · Wan 2.2"}
      </Button>

      {job.status !== "idle" && (
        <div className="rounded border p-3 text-sm flex flex-col gap-2">
          <p className="font-medium">{statusLabel[job.status]}</p>
          {job.jobId && (
            <p className="text-muted-foreground font-mono text-xs break-all">Job: {job.jobId}</p>
          )}
          {job.status === "running" && job.startedAt && (
            <p className="text-muted-foreground">
              Iniciado: {new Date(job.startedAt).toLocaleTimeString()}
            </p>
          )}
          {job.status === "failed" && job.error && (
            <p className="text-destructive">{job.error}</p>
          )}
          {job.status === "done" && (
            <div className="flex flex-col gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- video preview */}
              <video
                className="rounded w-full"
                controls
                src={`${VIDEO_API}/${job.jobId}/stream`}
              />
              <a
                className="underline text-sm"
                href={`${VIDEO_API}/${job.jobId}/stream`}
                download={`ecocupon-video-${job.jobId.slice(0, 8)}.mp4`}
              >
                Descargar MP4
              </a>
            </div>
          )}
        </div>
      )}

      {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
    </div>
  )
}
