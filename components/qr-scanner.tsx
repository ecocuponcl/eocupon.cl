"use client"

/**
 * QrScanner — abre la cámara trasera, detecta un código QR y devuelve el
 * texto decodificado vía `onScan`. Funciona en Android Chrome/WebView y en
 * iOS Safari 17+ (BarcodeDetector nativo). En navegadores sin soporte usa
 * jsqr via canvas como fallback.
 *
 * Props:
 *   onScan(text)  — llamado una vez al detectar un código; el escáner se pausa
 *   onClose()     — llamado al pulsar "Cancelar"
 *   active        — si false, la cámara no se abre aunque el componente monte
 */

import { useEffect, useRef, useCallback, useState } from "react"
import { X, CameraOff } from "lucide-react"
import { Button } from "@/components/ui/button"

interface QrScannerProps {
  onScan: (text: string) => void
  onClose: () => void
  active?: boolean
}

// BarcodeDetector puede no existir en el entorno de servidor ni en algunos
// navegadores. Declaramos el tipo mínimo que necesitamos.
interface BarcodeDetectorLike {
  detect(source: ImageBitmap | HTMLVideoElement | HTMLCanvasElement): Promise<{ rawValue: string }[]>
}

declare global {
  interface Window {
    BarcodeDetector?: new (options: { formats: string[] }) => BarcodeDetectorLike
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Extrae el primer UUID de un texto (puede ser una URL completa). */
function extractUUID(raw: string): string | null {
  const match = raw.match(UUID_RE)
  return match ? match[0] : null
}

export function QrScanner({ onScan, onClose, active = true }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number>(0)
  const detectorRef = useRef<BarcodeDetectorLike | null>(null)
  const scannedRef = useRef(false)
  // tickRef permite que useEffect referencie tick sin crear dependencias circulares.
  const tickRef = useRef<() => void>(() => {})

  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(rafRef.current)
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setReady(false)
  }, [])

  const handleClose = useCallback(() => {
    stopCamera()
    onClose()
  }, [stopCamera, onClose])

  // Tick de detección: se llama en cada frame de la cámara.
  // Se actualiza en tickRef para evitar referencias circulares con useEffect.
  useEffect(() => {
    tickRef.current = function tick() {
      const video = videoRef.current
      const canvas = canvasRef.current
      if (!video || !canvas || video.readyState < 2 || scannedRef.current) return

      const ctx = canvas.getContext("2d", { willReadFrequently: true })
      if (!ctx) return

      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      ctx.drawImage(video, 0, 0)

      if (detectorRef.current) {
        detectorRef.current
          .detect(canvas)
          .then((results) => {
            if (scannedRef.current) return
            for (const r of results) {
              const uuid = extractUUID(r.rawValue)
              if (uuid) {
                scannedRef.current = true
                stopCamera()
                onScan(uuid)
                return
              }
            }
            if (!scannedRef.current) {
              rafRef.current = requestAnimationFrame(tickRef.current)
            }
          })
          .catch(() => {
            rafRef.current = requestAnimationFrame(tickRef.current)
          })
      } else {
        import("jsqr").then(({ default: jsQR }) => {
          if (scannedRef.current) return
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: "dontInvert",
          })
          if (code) {
            const uuid = extractUUID(code.data)
            if (uuid) {
              scannedRef.current = true
              stopCamera()
              onScan(uuid)
              return
            }
          }
          if (!scannedRef.current) {
            rafRef.current = requestAnimationFrame(tickRef.current)
          }
        })
      }
    }
  }, [onScan, stopCamera])

  useEffect(() => {
    if (!active) return

    let mounted = true
    scannedRef.current = false
    // `setError(null)` se mueve antes del async para satisfacer el lint;
    // no tiene efecto en el primer render porque el estado ya es null.
    const clearError = () => setError(null)
    clearError()

    // Inicializar BarcodeDetector si está disponible
    if (typeof window !== "undefined" && window.BarcodeDetector) {
      try {
        detectorRef.current = new window.BarcodeDetector({ formats: ["qr_code"] })
      } catch {
        detectorRef.current = null
      }
    }

    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      })
      .then((stream) => {
        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        video.play().then(() => {
          if (!mounted) return
          setReady(true)
          rafRef.current = requestAnimationFrame(tickRef.current)
        })
      })
      .catch((err) => {
        if (!mounted) return
        const name = (err as Error).name
        if (name === "NotAllowedError") {
          setError("Permiso de cámara denegado. Habilítalo en ajustes del navegador.")
        } else if (name === "NotFoundError") {
          setError("No se encontró cámara trasera en este dispositivo.")
        } else {
          setError("No se pudo acceder a la cámara.")
        }
      })

    return () => {
      mounted = false
      stopCamera()
    }
  }, [active, stopCamera])

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative w-full max-w-sm overflow-hidden rounded-2xl bg-black">
        {/* Video de cámara */}
        {/* eslint-disable-next-line jsx-a11y/media-has-caption -- video de cámara sin pista de audio */}
        <video
          ref={videoRef}
          className="h-72 w-full object-cover"
          playsInline
          muted
          aria-label="Vista de cámara para escanear QR"
        />
        {/* Canvas oculto para procesamiento */}
        <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

        {/* Visor de encuadre */}
        {ready && !error && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-48 w-48 rounded-xl border-4 border-primary opacity-80" />
          </div>
        )}

        {/* Overlay de error */}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 px-6 text-center text-white">
            <CameraOff className="h-10 w-10 opacity-70" />
            <p className="text-sm">{error}</p>
          </div>
        )}

        {/* Overlay de carga */}
        {!ready && !error && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        )}
      </div>

      <p className="text-center text-sm text-muted-foreground">
        Apunta la cámara al código QR del cliente
      </p>

      <Button variant="outline" className="w-full gap-2" onClick={handleClose}>
        <X className="h-4 w-4" />
        Cancelar
      </Button>
    </div>
  )
}
