"use client"

import { useEffect, useState } from "react"
import { trialPath } from "@/lib/trial/navigation"

type Status = { ok?: boolean; ref?: string | null; confirmed?: boolean; activeUntil?: string | null; accepted?: boolean; sent?: boolean; error?: string }
async function request(action: string, extra?: Record<string, string>): Promise<Status> {
  const response = await fetch("/api/prueba", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...extra }) })
  const data = await response.json().catch(() => null)
  return data ?? { error: "No pudimos completar la solicitud." }
}

export function TrialPanel({ invitedBy }: { invitedBy: string | null }) {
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
      if (data.ref) {
        setShareUrl(window.location.origin + trialPath(data.ref))
        setStatus({ ...status, ...data })
      }
      if (data.accepted) setAccepted(true)
      if (data.sent) setNotice("Enviamos el cupón al correo verificado de tu cuenta.")
      if (data.activeUntil) {
        setStatus({ ...status, activeUntil: data.activeUntil })
        setNotice("Activaste 30 días de EcoCupón Pro.")
      }
    } catch { setError("No pudimos completar la solicitud."); }
    finally { setBusy(false) }
  }
  return <div className="mt-8 grid gap-5">
    {invitedBy && <section className="rounded-xl border p-4">
      <h2 className="font-semibold">Te invitaron a EcoCupón</h2>
      <p>Confirma esta invitación para que la otra persona pueda recibir su cupón. Esto no cambia tu plan.</p>
      <button className="eco-btn mt-3" disabled={busy || accepted}
        onClick={() => void act("accept", {ref: invitedBy})}>{accepted ? "Invitación confirmada" : "Confirmar invitación"}</button>
    </section>}
    <section className="rounded-xl border p-4">
      <h2 className="font-semibold">1. Comparte tu enlace</h2>
      {!shareUrl ? <button className="eco-btn mt-3" disabled={busy || Boolean(status.activeUntil)} onClick={() => void act("start")}>Crear mi enlace</button> :
        <div className="mt-3 flex flex-wrap gap-3">
          <a className="eco-btn eco-btn--primary" href={"https://wa.me/?text=" + encodeURIComponent("Te invito a conocer EcoCupón: " + shareUrl)}
            target="_blank" rel="noopener noreferrer">Compartir por WhatsApp</a>
          <button className="eco-btn" onClick={() => {
            if (!navigator.share) { setNotice("Copia el enlace para compartirlo en la red que prefieras."); return }
            void navigator.share({ title: "EcoCupón", text: "Te invito a conocer EcoCupón", url: shareUrl })
              .catch(() => setNotice("Puedes copiar tu enlace y compartirlo manualmente."))
          }}>Compartir en redes</button>
          <button className="eco-btn" onClick={() => {
            void navigator.clipboard.writeText(shareUrl).then(() => setNotice("Enlace copiado."))
              .catch(() => setError("Selecciona y copia el enlace manualmente."))
          }}>Copiar enlace</button>
          <input readOnly aria-label="Tu enlace de invitación" value={shareUrl} className="w-full rounded border px-3 py-2"/>
        </div>}
    </section>
    <section className="rounded-xl border p-4">
      <h2 className="font-semibold">2. Recibe tu cupón por correo</h2>
      <p>{status.confirmed ? "Tu invitación está confirmada." : "Necesitas una invitación confirmada. Abrir la hoja de compartir no cuenta."}</p>
      <div className="mt-3 flex flex-wrap gap-3">
        {!status.confirmed && shareUrl && <button className="eco-btn" disabled={busy} onClick={() => void act("status")}>Actualizar estado</button>}
        <button className="eco-btn eco-btn--primary" disabled={busy || !status.confirmed || Boolean(status.activeUntil)}
          onClick={() => void act("issue")}>Enviarme el cupón</button>
      </div>
    </section>
    <section className="rounded-xl border p-4">
      <h2 className="font-semibold">3. Activa la prueba</h2>
      {status.activeUntil ? <p>Tu cupón fue activado.</p> :
        <form className="mt-3 flex flex-wrap gap-3" onSubmit={e => { e.preventDefault(); void act("redeem", {code}) }}>
          <input required aria-label="Código del correo" className="rounded border px-3 py-2" maxLength={40}
            placeholder="Código del correo" value={code} onChange={e => setCode(e.target.value)} />
          <button className="eco-btn" disabled={busy || !code.trim()} type="submit">Activar 30 días</button>
        </form>}
    </section>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </div>
}
