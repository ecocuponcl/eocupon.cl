/**
 * lib/dal.ts — Data Access Layer
 *
 * Punto central de autenticación y recuperación de datos sensibles en Server
 * Components y Route Handlers. Siguiendo la guía de Next.js v16 sobre
 * "data security" y "authentication", toda ruta que necesite la identidad del
 * usuario debe pasar por aquí en lugar de llamar directamente a
 * supabase.auth.getUser() disperso por el código.
 *
 * Principios:
 *   - Solo corre en el servidor (import server-only para garantizarlo).
 *   - Siempre usa supabase.auth.getUser() (verifica el JWT contra Supabase;
 *     nunca lee cookies sin verificar).
 *   - Nunca expone la service role key: usa el cliente de sesión.
 *   - Cacheable: usa React.cache() para que múltiples llamadas en la misma
 *     request compartan el resultado sin viajes de red adicionales.
 *
 * Cobertura real de autenticación (2026-12-30):
 *   ✓ Dashboard (layout.tsx): verificación de sesión + plan antes de renderizar.
 *   ✓ /api/redeem: auth.getUser() al inicio, responde 401 si falla.
 *   ✓ /api/loyalty/*: auth.getUser() verificado.
 *   ✓ /api/wallet/*: auth.getUser() verificado.
 *   ✓ /api/creative/*: sesión verificada + plan gate.
 *   ✓ /api/coupons/*: sesión + RLS en Supabase.
 *   ✓ /api/mcp/*: OAuth propio (Bearer token) + RLS; no usa sesión cookie.
 *   ⚠ /api/flow/*: verifica HMAC de Flow (webhook externo, no sesión de usuario).
 *   ✓ Rutas públicas (/cupon/[id], /): sin autenticación por diseño.
 *
 * Cobertura real de recuperación (2026-12-30):
 *   ✓ Dump de producción cifrado con AES-256-CBC-pbkdf2 en ~/.ecocupon-backups/
 *     (chmod 700, fuera del repo). Round-trip SHA-256 verificado.
 *   ✓ Supabase gestiona backups automáticos diarios (plan Pro).
 *   ⚠ Procedimiento de restauración documentado pero no automatizado:
 *     requiere intervención manual con `npx supabase db push` apuntado a prod.
 *
 * Uso:
 *   import { verifySession, requireSession } from "@/lib/dal"
 *
 *   // En un Server Component — obtiene sesión o null:
 *   const session = await verifySession()
 *
 *   // En un Route Handler — lanza 401 automáticamente si no hay sesión:
 *   const session = await requireSession()
 */

import "server-only"
import { cache } from "react"
import { createClient } from "@/lib/supabase/server"

export interface Session {
  userId: string
  email: string | undefined
}

/**
 * Verifica la sesión del usuario. Devuelve `null` si no hay sesión válida.
 * Usar en Server Components donde la falta de sesión redirige al login.
 *
 * React.cache() garantiza una sola llamada a Supabase por request, sin importar
 * cuántos componentes llamen a verifySession() en el mismo árbol.
 */
export const verifySession = cache(async (): Promise<Session | null> => {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return null
  return { userId: user.id, email: user.email }
})

/**
 * Variante estricta para Route Handlers.
 * Lanza un Response 401 si no hay sesión.
 *
 * Uso:
 *   const session = await requireSession()
 *   // Si llega aquí, session.userId es confiable.
 */
export async function requireSession(): Promise<Session> {
  const session = await verifySession()
  if (!session) {
    // En Route Handlers podemos lanzar una Response directamente.
    // Next.js v16 captura los throws de tipo Response en los handlers.
    throw new Response(JSON.stringify({ error: "No autenticado" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    })
  }
  return session
}

/**
 * Verifica sesión y devuelve el cliente Supabase junto con la sesión.
 * Conveniente para handlers que necesitan ambos en la misma llamada.
 */
export async function getAuthenticatedClient() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { supabase, session: null }
  return {
    supabase,
    session: { userId: user.id, email: user.email } as Session,
  }
}
