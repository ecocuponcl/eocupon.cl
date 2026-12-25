"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import Link from "next/link"

interface AuthDetails {
  client: { name: string }
  scope: string
}

function redirectToClient(redirectUrl: string) {
  const url = new URL(redirectUrl)
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error("La dirección de retorno no es segura.")
  }
  window.location.replace(url.href)
}

const SCOPE_LABELS: Record<string, { label: string; description: string; icon: string }> = {
  openid:         { label: "Identidad",       description: "Tu identificador de usuario",             icon: "🔑" },
  email:          { label: "Correo",           description: "Tu dirección de correo electrónico",      icon: "✉️" },
  profile:        { label: "Perfil",           description: "Tu nombre de comercio",                  icon: "🏪" },
  offline_access: { label: "Acceso continuo",  description: "Renovar el acceso sin volver a autorizar", icon: "🔄" },
}

export function ConsentClient() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const authorizationId = searchParams.get("authorization_id") ?? ""

  const [user, setUser] = useState<{ email?: string | null } | null>(null)
  const [details, setDetails] = useState<AuthDetails | null>(null)
  const [loading, setLoading] = useState(!!authorizationId)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(
    authorizationId ? null : "No hay una solicitud de autorización activa. Vuelve a conectar el agente."
  )

  useEffect(() => {
    if (!authorizationId) {
      // No setState aquí — el estado inicial ya tiene el error
      return
    }

    const supabase = createClient()

    async function load() {
      try {
        const { data: { user: u } } = await supabase.auth.getUser()

        if (!u) {
          const returnTo = `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`
          router.replace(`/auth/login?next=${encodeURIComponent(returnTo)}`)
          return
        }
        setUser(u)

        const { data, error: detailsError } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId)
        if (detailsError) throw detailsError
        if (!data) throw new Error("No se encontraron los datos de la autorización.")

        // Supabase can reuse an existing grant and return the final callback
        // immediately. In that case there is no pending request to approve again.
        if ("redirect_url" in data) {
          redirectToClient(data.redirect_url)
          return
        }

        if (!("authorization_id" in data) || data.authorization_id !== authorizationId ||
            !data.client?.name || typeof data.scope !== "string") {
          throw new Error("No se pudo verificar el agente ni sus permisos.")
        }
        setDetails({ client: { name: data.client.name }, scope: data.scope })
      } catch (e) {
        setDetails(null)
        setError(e instanceof Error ? e.message : "La autorización no está disponible. Vuelve a conectar el agente.")
      }
      setLoading(false)
    }

    void load()
  }, [authorizationId, router])

  async function handleApprove() {
    if (!details || working || error) return
    setWorking(true)
    setError(null)
    try {
      const supabase = createClient()
      const { data, error: approveError } = await supabase.auth.oauth.approveAuthorization(
        authorizationId, { skipBrowserRedirect: true },
      )
      if (approveError) throw approveError
      if (!data?.redirect_url) throw new Error("El servidor no devolvió la dirección de retorno.")
      redirectToClient(data.redirect_url)
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo autorizar. Intenta de nuevo.")
      setWorking(false)
    }
  }

  async function handleDeny() {
    if (!details || working) return
    setWorking(true)
    try {
      const supabase = createClient()
      const { data, error: denyError } = await supabase.auth.oauth.denyAuthorization(
        authorizationId, { skipBrowserRedirect: true },
      )
      if (denyError) throw denyError
      if (!data?.redirect_url) throw new Error("El servidor no devolvió la dirección de retorno.")
      redirectToClient(data.redirect_url)
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo denegar. Vuelve a conectar el agente.")
      setWorking(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-muted-foreground">Cargando…</p>
      </div>
    )
  }

  const clientName = details?.client.name ?? "Agente no verificado"
  const scopes = (details?.scope ?? "").split(/\s+/).filter(Boolean)

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm space-y-6 rounded-2xl border border-border bg-card p-7 shadow-sm">
        {/* Cabecera */}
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

        {/* Cuenta autenticada */}
        {user && (
          <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
            <p className="font-medium text-foreground">Tu cuenta</p>
            <p className="text-muted-foreground">{user.email}</p>
          </div>
        )}

        {/* Permisos */}
        {scopes.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">Este agente podrá:</p>
            <ul className="space-y-2.5">
              {scopes.map((scope) => (
                <li key={scope} className="flex items-start gap-2.5 text-sm">
                  <span className="mt-0.5 text-base leading-none" aria-hidden>
                    {(SCOPE_LABELS[scope]?.icon ?? "🔑")}
                  </span>
                  <div>
                    <span className="font-medium text-foreground">
                      {(SCOPE_LABELS[scope]?.label ?? scope)}
                    </span>
                    <span className="ml-1 text-muted-foreground">
                      — {(SCOPE_LABELS[scope]?.description ?? "Permiso solicitado por el agente")}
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

        {/* Error */}
        {error && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}

        {/* Aviso de revocación */}
        <p className="text-xs text-muted-foreground">
          Puedes revocar este acceso desde{" "}
          <Link href="/dashboard/cuenta" className="font-medium text-primary hover:underline">
            Mi cuenta
          </Link>
          .
        </p>

        {/* Botones */}
        <div className="space-y-3">
          <button
            type="button"
            disabled={working || !!error || !details}
            onClick={handleApprove}
            className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            {working ? "Autorizando…" : `Autorizar a ${clientName}`}
          </button>
          <button
            type="button"
            disabled={working || !details}
            onClick={handleDeny}
            className="block w-full rounded-xl border border-border px-4 py-2.5 text-center text-sm font-medium text-foreground hover:bg-muted disabled:opacity-60"
          >
            Denegar
          </button>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          Ecocupon nunca comparte tu contraseña con agentes externos.
        </p>
      </div>
    </div>
  )
}
