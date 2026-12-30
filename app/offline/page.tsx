/**
 * /offline — Pantalla mostrada por el Service Worker cuando el navegador
 * intenta una navegación sin red y la ruta no está en caché.
 *
 * Esta página es estática (no hace fetch de datos) y está precacheada por
 * sw.js durante la instalación, por lo que siempre está disponible offline.
 *
 * IMPORTANTE: Esta pantalla NO permite completar canjes ni pagos.
 * El botón de reintentar recarga la página; el SW volverá a intentar la
 * navegación original que disparó el fallback.
 */

import type { Metadata } from "next"
import { WifiOff } from "lucide-react"
import Link from "next/link"
import { ReloadButton } from "./reload-button"

export const metadata: Metadata = {
  title: "Sin conexión · EcoCupon",
  robots: { index: false },
}

export default function OfflinePage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-4 text-center">
      <WifiOff className="h-16 w-16 text-muted-foreground" aria-hidden />

      <div className="max-w-sm space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          Sin conexión
        </h1>
        <p className="text-muted-foreground">
          No hay red disponible. Los canjes y pagos requieren conexión y no
          pueden completarse offline.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        {/* Recargar: el SW reintenta la navegación original */}
        <ReloadButton />

        {/* Ir al inicio: siempre disponible porque el shell está precacheado */}
        <Link
          href="/"
          className="rounded-md border border-input bg-background px-5 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          Ir al inicio
        </Link>
      </div>

      <p className="text-xs text-muted-foreground">
        La app reanudará cuando detecte conexión.
      </p>
    </div>
  )
}
