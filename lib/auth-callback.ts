"use client"

/**
 * auth-callback.ts
 *
 * Construye la URL de callback de autenticación de forma segura.
 *
 * Problema resuelto:
 *   Supabase Auth valida cada emailRedirectTo / redirectTo contra la lista
 *   "Redirect URLs" del Dashboard.  Cuando el código usaba
 *   window.location.origin + "/auth/callback" la URL base era exacta, pero
 *   trialAuthLink añade "?next=..." generando una URL diferente que Supabase
 *   rechazaba con 400 validation_failed: invalid redirect_uri.
 *
 *   La solución es:
 *     - Usar NEXT_PUBLIC_SITE_URL como base en producción (nunca window.location.origin).
 *     - En desarrollo local, seguir usando window.location.origin para que el
 *       dev server en localhost también funcione.
 *     - En el Dashboard de Supabase registrar el patrón wildcard mínimo:
 *         https://www.ecocupon.cl/**
 *       que cubre /auth/callback con cualquier query string (?next=...).
 *       No se usa *.vercel.app — solo el dominio propio.
 *
 * Uso:
 *   import { buildAuthCallbackUrl } from "@/lib/auth-callback"
 *   const callback = buildAuthCallbackUrl()
 *   // Resultado en prod:  "https://www.ecocupon.cl/auth/callback"
 *   // Resultado en local: "http://localhost:3000/auth/callback"
 */
export function buildAuthCallbackUrl(): string {
  // NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL permite sobreescribir en desarrollo local
  // cuando el Supabase local no está configurado con localhost (ej: Supabase Cloud + localhost).
  if (process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL) {
    return process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL
  }

  // En producción Vercel: NEXT_PUBLIC_SITE_URL está definida y es siempre
  // https://www.ecocupon.cl — sin importar desde qué preview se sirva la página.
  // Esto garantiza que el redirect registrado en Supabase coincida exactamente.
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "") + "/auth/callback"
  }

  // Fallback solo en SSR de Node o en tests donde window no existe.
  if (typeof window === "undefined") {
    return "https://www.ecocupon.cl/auth/callback"
  }

  // Fallback local (localhost:3000, etc.) — solo cuando ninguna variable está definida.
  return window.location.origin + "/auth/callback"
}
