"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { capabilities } from "@/lib/agent-permissions"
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
  const [loading, setLoading] = useState(!!authorizationId)
  const [permissions,setPermissions]=useState<string[]>(["read"])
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
      // 1. Verificar sesión
      const { data: { user: u } } = await supabase.auth.getUser()

      if (!u) {
        // Sin sesión: redirigir al login preservando la URL completa
        const returnTo = `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`
        router.replace(`/auth/login?next=${encodeURIComponent(returnTo)}`)
        return
      }
      setUser(u)

      const {data,error} = await supabase.auth.oauth.getAuthorizationDetails(authorizationId)
      if (error || !data) setError("No pudimos verificar la solicitud. Vuelve a conectar el agente.")
      else if ("redirect_url" in data) { window.location.assign(data.redirect_url); return }
      else if (data.user.id!==u.id) setError("La sesión cambió.")
      else setDetails({client:data.client,scopes:data.scope.split(" ")})
      setLoading(false)
    }

    void load().catch(()=>{setError("No pudimos consultar la autorización.");setLoading(false)})
  }, [authorizationId, router])

  async function handleApprove() {
    setWorking(true)
    try {
      const response=await fetch("/api/oauth/consent",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id:authorizationId,permissions})})
      if (!response.ok) throw Error()
      window.location.assign((await response.json()).redirect)
    } catch { setError("No se pudo guardar el consentimiento. Vuelve a iniciar la conexión.") }
    finally { setWorking(false) }
  }

  async function handleDeny() {
    setWorking(true)
    try {
      const {error}=await createClient().auth.oauth.denyAuthorization(authorizationId)
      if (error) setError("No se pudo completar el rechazo.")
    } finally {setWorking(false)}
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-muted-foreground">Cargando…</p>
      </div>
    )
  }

  const clientName = details?.client?.name ?? "Un agente externo"
  const scopes = (details?.scopes ?? [])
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

        <fieldset className="space-y-2">
          <legend>Permisos de Ecocupon</legend>
          {Object.entries(capabilities).map(([key,label])=><label key={key} className="flex gap-2 text-sm">
            <input type="checkbox" checked={permissions.includes(key)}
              onChange={e=>setPermissions(e.target.checked?[...permissions,key]:permissions.filter(p=>p!==key))} />
            {label}
          </label>)}
        </fieldset>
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
