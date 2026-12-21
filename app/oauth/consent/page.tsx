/**
 * Pantalla de consentimiento OAuth 2.1 — /oauth/consent
 *
 * Supabase redirige aquí con ?authorization_id=<id> después de validar
 * el PKCE del cliente MCP. Esta página:
 *   1. Verifica que el usuario tiene sesión de Ecocupon
 *   2. Llama a supabase.auth.oauth.getAuthorizationDetails(id) para
 *      obtener el nombre del cliente y los scopes solicitados
 *   3. Muestra la pantalla de Autorizar / Denegar
 *   4. Llama a supabase.auth.oauth.approveAuthorization(id) o denyAuthorization(id)
 *
 * Todo ocurre en el cliente (supabase-js): Supabase maneja el backend
 * (emitir el code, redirigir al cliente MCP con ?code=).
 *
 * Configurado en Supabase Dashboard → Auth → OAuth Server:
 *   Authorization Path: /oauth/consent
 */

import { ConsentClient } from "./consent-client"
import { Suspense } from "react"

export const dynamic = "force-dynamic"

export default function OAuthConsentPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><p className="text-sm text-muted-foreground">Cargando…</p></div>}>
      <ConsentClient />
    </Suspense>
  )
}
