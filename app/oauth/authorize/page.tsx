/**
 * Pantalla de consentimiento OAuth 2.1 para agentes MCP.
 *
 * Supabase OAuth Server redirige aquí después de verificar el PKCE challenge
 * del cliente (Claude, Kiro, Codex, etc.). El usuario ve:
 *   - Qué aplicación o agente solicita acceso
 *   - Qué permisos solicita
 *   - Un botón Autorizar y un botón Denegar
 *
 * Esta página recibe los siguientes query params de Supabase:
 *   - client_id: identificador del cliente OAuth registrado
 *   - client_name: nombre del cliente (si está disponible)
 *   - redirect_uri: URL de retorno al cliente
 *   - scope: scopes solicitados (openid, email, offline_access, etc.)
 *   - state: valor de estado del cliente para prevenir CSRF
 *   - code_challenge: PKCE challenge
 *   - code_challenge_method: S256
 *
 * Para APROBAR: POST al endpoint de Supabase que continúa el flujo.
 * Para DENEGAR: redirigir al redirect_uri con error=access_denied.
 *
 * IMPORTANTE: Esta página requiere que el usuario esté autenticado en
 * Ecocupon. Si no hay sesión, redirigir a login con ?next= de vuelta aquí.
 *
 * Requisito de activación:
 *   Dashboard Supabase → Authentication → OAuth Server → Enable
 *   y configurar esta URL como Authorization UI:
 *   https://www.ecocupon.cl/oauth/authorize
 */

import { redirect } from "next/navigation"
import { cookies } from "next/headers"
import { createClient } from "@/lib/supabase/server"
import { SITE_URL } from "@/lib/site-url"
import { buildVerifiedClientErrorUrl, isValidUuid } from "@/lib/oauth/security"
import { getVerifiedOAuthRedirectUri } from "@/lib/oauth/approve"
import Link from "next/link"

/** Nombres amigables para los scopes que solicitarán los agentes. */
const SCOPE_LABELS: Record<string, { label: string; description: string }> = {
  openid:         { label: "Identidad",         description: "Leer tu identificador de usuario" },
  email:          { label: "Correo",             description: "Leer tu dirección de correo electrónico" },
  profile:        { label: "Perfil",             description: "Leer tu nombre de comercio" },
  offline_access: { label: "Acceso continuo",    description: "Renovar el acceso sin que tengas que volver a autorizar" },
}

/** Iconos para los scopes (SVG inline para evitar dependencias). */
const SCOPE_ICONS: Record<string, string> = {
  openid:         "🔑",
  email:          "✉️",
  profile:        "🏪",
  offline_access: "🔄",
}

export default async function OAuthAuthorizePage({
  searchParams,
}: {
  searchParams: Promise<{
    client_id?: string
    client_name?: string
    redirect_uri?: string
    scope?: string
    state?: string
    code_challenge?: string
    code_challenge_method?: string
    response_type?: string
    // Parámetro interno de Supabase para confirmar el consentimiento
    authorization_id?: string
  }>
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const params = await searchParams

  // Si no hay sesión, redirigir al login manteniendo todos los parámetros.
  if (!user) {
    const currentUrl = `/oauth/authorize?${new URLSearchParams(params as Record<string, string>)}`
    redirect(`/auth/login?next=${encodeURIComponent(currentUrl)}`)
  }

  const clientId   = params.client_id ?? ""
  const clientName = params.client_name ?? params.client_id ?? "Una aplicación o agente externo"
  const redirectUri = params.redirect_uri ?? ""
  const rawScope   = params.scope ?? "openid"
  const state      = params.state ?? ""
  const authId     = params.authorization_id ?? ""

  const scopes = rawScope
    .split(/\s+/)
    .filter(Boolean)
    .filter((s) => s in SCOPE_LABELS)

  // Construir la URL de denegación solo contra un redirect_uri verificado
  // en Supabase Auth para este authorization_id (evita XSS javascript: y Open Redirect).
  const cookieHeader = (await cookies()).toString()
  const verifiedRedirectUri = isValidUuid(authId)
    ? await getVerifiedOAuthRedirectUri(authId, cookieHeader)
    : null
  const denyUrl = buildVerifiedClientErrorUrl({
    siteUrl: SITE_URL,
    fallbackPath: "/oauth/consent",
    verifiedRedirectUri,
    errorCode: "access_denied",
    description: "El usuario denegó el acceso",
    state,
  })

  // La confirmación la procesa la ruta API adjunta (/api/oauth/authorize).
  const confirmAction = `/api/oauth/authorize`

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm space-y-6 rounded-2xl border border-border bg-card p-7 shadow-sm">
        {/* Cabecera */}
        <div className="space-y-2 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
            <span className="text-2xl" aria-hidden>🔗</span>
          </div>
          <h1 className="text-lg font-bold text-foreground">
            Autorizar acceso
          </h1>
          <p className="text-sm text-muted-foreground">
            <strong className="text-foreground">{clientName}</strong> solicita
            acceso a tu cuenta de Ecocupon.
          </p>
        </div>

        {/* Cuenta autenticada */}
        <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
          <p className="font-medium text-foreground">Tu cuenta</p>
          <p className="text-muted-foreground">{user.email}</p>
        </div>

        {/* Permisos solicitados */}
        {scopes.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">
              Este agente podrá:
            </p>
            <ul className="space-y-2.5">
              {scopes.map((scope) => (
                <li key={scope} className="flex items-start gap-2.5 text-sm">
                  <span className="mt-0.5 text-base leading-none" aria-hidden>
                    {SCOPE_ICONS[scope] ?? "•"}
                  </span>
                  <div>
                    <span className="font-medium text-foreground">
                      {SCOPE_LABELS[scope]?.label ?? scope}
                    </span>
                    <span className="ml-1 text-muted-foreground">
                      — {SCOPE_LABELS[scope]?.description ?? scope}
                    </span>
                  </div>
                </li>
              ))}
              {/* Las capacidades MCP van más allá de los scopes OAuth */}
              <li className="flex items-start gap-2.5 text-sm">
                <span className="mt-0.5 text-base leading-none" aria-hidden>🧾</span>
                <div>
                  <span className="font-medium text-foreground">Cupones</span>
                  <span className="ml-1 text-muted-foreground">
                    — Crear, listar y medir cupones de tu cuenta
                  </span>
                </div>
              </li>
            </ul>
          </div>
        )}

        {/* Aviso de revocación */}
        <p className="text-xs text-muted-foreground">
          Puedes revocar este acceso en cualquier momento desde{" "}
          <Link href="/dashboard/cuenta" className="font-medium text-primary hover:underline">
            Mi cuenta
          </Link>
          .
        </p>

        {/* Botones */}
        <form method="POST" action={confirmAction} className="space-y-3">
          <input type="hidden" name="authorization_id" value={authId} />
          <input type="hidden" name="client_id"        value={clientId} />
          <input type="hidden" name="redirect_uri"     value={redirectUri} />
          <input type="hidden" name="state"            value={state} />
          <button
            type="submit"
            className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Autorizar a {clientName}
          </button>
          <a
            href={denyUrl}
            className="block w-full rounded-xl border border-border px-4 py-2.5 text-center text-sm font-medium text-foreground hover:bg-muted"
          >
            Denegar
          </a>
        </form>

        {/* Pie */}
        <p className="text-center text-xs text-muted-foreground">
          Ecocupon nunca comparte tu contraseña con agentes externos.
        </p>
      </div>
    </div>
  )
}
