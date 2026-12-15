"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { trialPath } from "@/lib/trial/navigation"
import { isTrialPlan, TRIAL_LABELS, type TrialPlan } from "@/lib/trial/plans"

type Status = { ok?: boolean; ref?: string | null; activeUntil?: string | null; accepted?: boolean; sent?: boolean; plan?: TrialPlan | null; error?: string }
async function request(action: string, extra?: Record<string, string>): Promise<Status> {
  const response = await fetch("/api/prueba", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...extra }) })
  return await response.json().catch(() => null) ?? { error: "No pudimos completar la solicitud." }
}

const date = new Intl.DateTimeFormat("es-CL", { dateStyle: "long", timeZone: "America/Santiago" })

export function TrialPanel({ invitedBy, initialPlan }: { invitedBy: string | null; initialPlan: TrialPlan }) {
  const [plan, setPlan] = useState<TrialPlan>(initialPlan)
  const [status, setStatus] = useState<Status>({})
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState("")
  const [accepted, setAccepted] = useState(false)
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")
  const [shareUrl, setShareUrl] = useState("")
  useEffect(() => {
    let current = true
    void request("status").then(s => {
      if (!current) return
      setStatus(s)
      if (s.plan) setPlan(s.plan)
      if (s.ref) setShareUrl(window.location.origin + trialPath(s.ref))
      if (s.error) setError(s.error)
    }).catch(() => { if (current) setError("No pudimos consultar el estado de la prueba.") })
    return () => { current = false }
  }, [])

  async function act(action: string, extra?: Record<string, string>) {
    setBusy(true); setError(""); setNotice("")
    try {
      const data = await request(action, extra)
      if (!data.ok) { setError(data.error ?? "No pudimos completar la solicitud."); return }
      if (data.ref) setShareUrl(window.location.origin + trialPath(data.ref))
      if (data.plan || data.activeUntil) setStatus(previous => ({ ...previous, ...data }))
      if (data.accepted) setAccepted(true)
      if (data.sent) setNotice("Enviamos el cupón de " + TRIAL_LABELS[data.plan ?? plan] + " al correo verificado de tu cuenta.")
      if (data.activeUntil) setNotice("Activaste 30 días de EcoCupon.cl " + TRIAL_LABELS[data.plan ?? plan] + ".")
    } catch { setError("No pudimos completar la solicitud.") }
    finally { setBusy(false) }
  }

  if (status.activeUntil) {
    return <section className="mt-8 rounded-xl border p-5">
      <h2 className="text-xl font-semibold">Cupón activado</h2>
      <p className="mt-2">
        Prueba de {TRIAL_LABELS[status.plan ?? plan]} hasta el {date.format(new Date(status.activeUntil))}. Sin renovación automática.
      </p>
      <Link href="/dashboard/crear" className="eco-btn eco-trial-cta mt-4">Crear cupón</Link>
    </section>
  }

  return <div className="mt-8 grid gap-5">
    {invitedBy && <section className="rounded-xl border p-4">
      <h2 className="font-semibold">Te invitaron a EcoCupon.cl</h2>
      <p>Confirmar la invitación es opcional y no cambia tu plan.</p>
      <button className="eco-btn mt-3" disabled={busy || accepted}
        onClick={() => void act("accept", {ref: invitedBy})}>{accepted ? "Invitación confirmada" : "Confirmar invitación"}</button>
    </section>}
    <section className="rounded-xl border p-4">
      <h2 className="font-semibold">1. Elige tu plan y recibe el cupón</h2>
      <p>Tu correo está verificado. No necesitas compartir ni registrar tarjeta.</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <label className="flex items-center gap-2">Plan
          <select value={plan} disabled={busy}
            onChange={e => { if (isTrialPlan(e.target.value)) setPlan(e.target.value) }}
            className="rounded border bg-background px-3 py-2">
            <option value="pro">Pro · 50 cupones al mes</option>
            <option value="business">Business · Cupones ilimitados</option>
          </select>
        </label>
        <button className="eco-btn eco-trial-cta" disabled={busy}
          onClick={() => void act("issue", {plan})}>Enviarme cupón de {TRIAL_LABELS[plan]}</button>
      </div>
    </section>
    <section className="rounded-xl border p-4">
      <h2 className="font-semibold">2. Activa la prueba</h2>
      <form className="mt-3 flex flex-wrap gap-3" onSubmit={e => { e.preventDefault(); void act("redeem", {code}) }}>
          <input required aria-label="Código del correo" className="rounded border px-3 py-2" maxLength={40}
            placeholder="Código del correo" value={code} onChange={e => setCode(e.target.value)} />
          <button className="eco-btn" disabled={busy || !code.trim()} type="submit">Activar 30 días</button>
      </form>
    </section>
    <details className="rounded-xl border p-4">
      <summary className="font-semibold">Invitar a alguien (opcional)</summary>
      {!shareUrl ? <button className="eco-btn mt-3" disabled={busy} onClick={() => void act("start")}>Crear enlace de invitación</button> :
        <div className="mt-3 flex flex-wrap gap-3">
          <a className="eco-btn" href={"https://wa.me/?text=" + encodeURIComponent("Conoce EcoCupon.cl: " + shareUrl)}
            target="_blank" rel="noopener noreferrer">Compartir por WhatsApp</a>
          <button className="eco-btn" onClick={() => {
            if (!navigator.share) { setNotice("Copia el enlace para compartirlo en la red que prefieras."); return }
            void navigator.share({ title: "EcoCupon.cl", url: shareUrl })
              .catch(() => setNotice("Puedes copiar tu enlace y compartirlo manualmente."))
          }}>Compartir en redes</button>
          <input readOnly aria-label="Tu enlace de invitación" value={shareUrl} className="w-full rounded border px-3 py-2"/>
        </div>}
    </details>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </div>
}
