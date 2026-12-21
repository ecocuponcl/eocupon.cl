"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import Link from "next/link"

interface AuthDetails {
  client?: {
    name?: string
    description?: string
    redirect_uris?: string[]
  }
  scopes?: string[]
  state?: string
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
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!authorizationId) {
      setError("No hay una solicitud de autorización activa. Vuelve a conectar el agente.")
      setLoading(false)
      return
    }

    const supabase = createClient()

    async function load() {
      // 1. Verificar sesión
      const { data: { user: u } } = await supabase.auth.getUser()

      if (!u) {
        // Sin sesión: redirigir al login preservando la URL completa
        const returnTo = `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`
        router.replace(`/auth/login?next=${encodeURIComponent(returnTo)}`)
        return
      }
      setUser(u)

      // 2. Obtener detalles de la autorización
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const auth = supabase.auth as any
        if (typeof auth.oauth?.getAuthorizationDetails === "function") {
          const { data, error: detailsError } = await auth.oauth.getAuthorizationDetails(authorizationId)
          if (detailsError) throw detailsError
          setDetails(data ?? {})
        } else {
          // supabase-js < versión con oauth.getAuthorizationDetails: usar fallback
          setDetails({ scopes: ["openid", "email", "offline_access"] })
        }
      } catch (e) {
        console.error("[consent] getAuthorizationDetails:", e)
        setDetails({ scopes: ["openid", "email", "offline_access"] })
      }

      setLoading(false)
    }

    void load()
  }, [authorizationId, router])

  async function handleApprove() {
    setWorking(true)
    setError(null)
    try {
      const supabase = createClient()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const auth = supabase.auth as any
      if (typeof auth.oauth?.approveAuthorization === "function") {
        const { error: approveError } = await auth.oauth.approveAuthorization(authorizationId)
        if (approveError) throw approveError
        // Supabase redirige automáticamente al redirect_uri del cliente con el code
      } else {
        // Fallback para versiones antiguas de supabase-js: llamada directa al endpoint
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
        const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
        const { data: { session } } = await supabase.auth.getSession()
        const accessToken = session?.access_token ?? ""

        const res = await fetch(
          `${supabaseUrl}/auth/v1/oauth/consent/${encodeURIComponent(authorizationId)}/approve`,
          {
            method: "POST",
            headers: {
              "apikey": anonKey,
              "Authorization": `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
          },
        )

        if (res.redirected) {
          window.location.href = res.url
          return
        }

        // Si devuelve la URL de redirección en el body
        const body = await res.json().catch(() => null)
        if (body?.url) {
          window.location.href = body.url
          return
        }

        if (!res.ok) {
          throw new Error(body?.message ?? `Error ${res.status}`)
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo autorizar. Intenta de nuevo.")
      setWorking(false)
    }
  }

  async function handleDeny() {
    setWorking(true)
    try {
      const supabase = createClient()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const auth = supabase.auth as any
      if (typeof auth.oauth?.denyAuthorization === "function") {
        await auth.oauth.denyAuthorization(authorizationId)
      } else {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
        const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
        const { data: { session } } = await supabase.auth.getSession()
        await fetch(
          `${supabaseUrl}/auth/v1/oauth/consent/${encodeURIComponent(authorizationId)}/deny`,
          {
            method: "POST",
            headers: { "apikey": anonKey, "Authorization": `Bearer ${session?.access_token ?? ""}` },
          },
        )
      }
    } catch (e) {
      console.error("[consent] deny:", e)
    } finally {
      router.replace("/dashboard")
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-muted-foreground">Cargando…</p>
      </div>
    )
  }

  const clientName = details?.client?.name ?? "Un agente externo"
  const scopes = (details?.scopes ?? ["openid", "email", "offline_access"])
    .filter((s) => s in SCOPE_LABELS)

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
                    {SCOPE_LABELS[scope].icon}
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
            disabled={working || !!error}
            onClick={handleApprove}
            className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            {working ? "Autorizando…" : `Autorizar a ${clientName}`}
          </button>
          <button
            type="button"
            disabled={working}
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
