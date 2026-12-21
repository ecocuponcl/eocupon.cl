/**
 * Pantalla de consentimiento OAuth 2.1 — ruta /oauth/consent
 *
 * Supabase OAuth Server redirige aquí tras verificar el PKCE challenge.
 * El usuario ve qué agente solicita acceso y qué puede hacer, y elige
 * Autorizar o Denegar.
 *
 * Configurado en Supabase Dashboard → Auth → OAuth Server:
 *   Authorization Path: /oauth/consent
 *
 * Si no hay sesión activa, redirige al login con ?next= de regreso aquí.
 */

import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { SITE_URL } from "@/lib/site-url"
import Link from "next/link"

const SCOPE_LABELS: Record<string, { label: string; description: string }> = {
  openid:         { label: "Identidad",        description: "Leer tu identificador de usuario" },
  email:          { label: "Correo",            description: "Leer tu dirección de correo electrónico" },
  profile:        { label: "Perfil",            description: "Leer tu nombre de comercio" },
  offline_access: { label: "Acceso continuo",   description: "Renovar el acceso sin volver a autorizar" },
}

const SCOPE_ICONS: Record<string, string> = {
  openid:         "🔑",
  email:          "✉️",
  profile:        "🏪",
  offline_access: "🔄",
}

export default async function OAuthConsentPage({
  searchParams,
}: {
  searchParams: Promise<{
    client_id?: string
    client_name?: string
    redirect_uri?: string
    scope?: string
    state?: string
    authorization_id?: string
  }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const params = await searchParams

  if (!user) {
    const currentUrl = `/oauth/consent?${new URLSearchParams(params as Record<string, string>)}`
    redirect(`/auth/login?next=${encodeURIComponent(currentUrl)}`)
  }

  const clientId    = params.client_id ?? ""
  const clientName  = params.client_name ?? params.client_id ?? "Una aplicación o agente"
  const redirectUri = params.redirect_uri ?? ""
  const rawScope    = params.scope ?? "openid"
  const state       = params.state ?? ""
  const authId      = params.authorization_id ?? ""

  const scopes = rawScope.split(/\s+/).filter((s) => s in SCOPE_LABELS)

  const denyUrl = redirectUri
    ? `${redirectUri}${redirectUri.includes("?") ? "&" : "?"}error=access_denied&error_description=${encodeURIComponent("El usuario denegó el acceso")}&state=${encodeURIComponent(state)}`
    : SITE_URL

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm space-y-6 rounded-2xl border border-border bg-card p-7 shadow-sm">
        <div className="space-y-2 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
            <span className="text-2xl" aria-hidden>🔗</span>
          </div>
          <h1 className="text-lg font-bold text-foreground">Autorizar acceso</h1>
          <p className="text-sm text-muted-foreground">
            <strong className="text-foreground">{clientName}</strong> solicita
            acceso a tu cuenta de Ecocupon.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
          <p className="font-medium text-foreground">Tu cuenta</p>
          <p className="text-muted-foreground">{user.email}</p>
        </div>

        {scopes.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">Este agente podrá:</p>
            <ul className="space-y-2.5">
              {scopes.map((scope) => (
                <li key={scope} className="flex items-start gap-2.5 text-sm">
                  <span className="mt-0.5 text-base leading-none" aria-hidden>
                    {SCOPE_ICONS[scope] ?? "•"}
                  </span>
                  <div>
                    <span className="font-medium text-foreground">
                      {SCOPE_LABELS[scope].label}
                    </span>
                    <span className="ml-1 text-muted-foreground">
                      — {SCOPE_LABELS[scope].description}
                    </span>
                  </div>
                </li>
              ))}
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

        <p className="text-xs text-muted-foreground">
          Puedes revocar este acceso desde{" "}
          <Link href="/dashboard/cuenta" className="font-medium text-primary hover:underline">
            Mi cuenta
          </Link>
          .
        </p>

        <form method="POST" action="/api/oauth/consent" className="space-y-3">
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

        <p className="text-center text-xs text-muted-foreground">
          Ecocupon nunca comparte tu contraseña con agentes externos.
        </p>
      </div>
    </div>
  )
}
