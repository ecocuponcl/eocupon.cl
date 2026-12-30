"use client"

/**
 * PwaInit — registra el Service Worker en el cliente.
 *
 * Se incluye en el RootLayout para que el SW esté disponible en toda la app.
 * Usa useEffect para correr solo en el cliente, después de la hidratación.
 *
 * El SW se sirve desde /sw.js con cabeceras:
 *   Cache-Control: no-cache, no-store, must-revalidate
 *   Content-Security-Policy: default-src 'self'; script-src 'self'
 * (configurado en next.config.ts)
 *
 * Solo registra si el navegador soporta Service Workers. En desarrollo
 * (localhost) el registro se omite para no interferir con HMR.
 */

import { useEffect } from "react"

export function PwaInit() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return
    // No registrar en desarrollo: HMR y el SW pueden entrar en conflicto.
    if (process.env.NODE_ENV !== "production") return

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(err => {
        // Error no crítico: la app funciona sin SW.
        console.warn("[SW] registro fallido:", err)
      })
  }, [])

  return null
}
