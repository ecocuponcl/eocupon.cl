"use client"

/**
 * OfflineBanner
 *
 * Muestra una franja visible cuando el navegador detecta pérdida de red.
 * Usa el hook useOffline de Next.js v16 (experimental.useOffline habilitado
 * en next.config.ts), que combina el evento window.offline con detección
 * real de fallo de fetch — más confiable que navigator.onLine solo.
 *
 * SEGURIDAD: Mientras el banner esté visible, los botones de "Confirmar canje"
 * y "Pagar" están deshabilitados. Esta restricción existe exclusivamente en la
 * UI; la protección real la provee el servidor (redeem_coupon con SELECT FOR
 * UPDATE + request_id idempotente + RLS). El banner es un aviso al usuario,
 * no el control de seguridad principal.
 *
 * No se permiten canjes ni pagos offline por diseño: una transacción offline
 * que se reintente al volver a conectar puede duplicar canjes si el servidor
 * no recibe la respuesta correctamente. La arquitectura usa idempotencia en
 * el servidor para manejar reintentos, pero la UI bloquea el envío mientras
 * se sabe que hay falla de red para evitar que el usuario confirme dos veces.
 */

import { useOffline } from "next/offline"
import { WifiOff } from "lucide-react"

export function OfflineBanner() {
  const isOffline = useOffline()
  if (!isOffline) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[9999] flex items-center gap-2 bg-amber-500 px-4 py-2 text-sm font-medium text-white shadow-md"
    >
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden />
      <span>
        Sin conexión — los canjes y pagos no están disponibles offline.
        Reconectando…
      </span>
    </div>
  )
}

/**
 * Hook exportado para que componentes individuales (botón Confirmar canje,
 * botón Pagar) puedan deshabilitarse cuando no hay red.
 *
 * Uso:
 *   import { useIsOffline } from "@/app/offline-banner"
 *   const isOffline = useIsOffline()
 *   <button disabled={isOffline}>Confirmar canje</button>
 */
export function useIsOffline(): boolean {
  return useOffline()
}
