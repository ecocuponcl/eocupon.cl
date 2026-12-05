"use client"

import { useState, type FormEvent } from "react"

type Result =
  | { kind: "idle" }
  | { kind: "ok"; emailSent: boolean }
  | { kind: "err"; message: string; waHref: string }

const PHONE = "56979540471"
const WA = `https://wa.me/${PHONE}`

export function CitizenSignup() {
  const [enviando, setEnviando] = useState(false)
  const [result, setResult] = useState<Result>({ kind: "idle" })

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    if (!form.checkValidity()) {
      form.reportValidity()
      return
    }
    const fd = new FormData(form)
    // Honeypot: si viene relleno, no enviamos.
    if (String(fd.get("website") ?? "").trim() !== "") return

    const payload = {
      rol: "ciudadano",
      organizacion: "",
      nombre: "",
      comuna: String(fd.get("comuna") ?? ""),
      email: String(fd.get("email") ?? ""),
      origen: "landing_recicla_vecino",
    }

    setEnviando(true)
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = (await res.json().catch(() => null)) as { ok?: boolean; emailSent?: boolean } | null
      if (res.ok && data?.ok) {
        setResult({ kind: "ok", emailSent: Boolean(data.emailSent) })
      } else {
        setResult({ kind: "err", message: `No pudimos registrar tu interés (código ${res.status}).`, waHref: waLink(payload) })
      }
    } catch {
      setResult({ kind: "err", message: "No pudimos conectar con el registro.", waHref: waLink(payload) })
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form className="card" onSubmit={onSubmit} noValidate>
      <div className="row2">
        <div className="field">
          <label htmlFor="vecino-comuna">Comuna</label>
          <input id="vecino-comuna" name="comuna" type="text" autoComplete="address-level2" placeholder="Ej. Ñuñoa" required />
        </div>
        <div className="field">
          <label htmlFor="vecino-email">Email</label>
          <input id="vecino-email" name="email" type="email" autoComplete="email" placeholder="nombre@correo.cl" required />
        </div>
      </div>

      {/* Honeypot anti-spam (oculto para personas) */}
      <div aria-hidden="true" style={{ position: "absolute", left: "-9999px" }}>
        <label htmlFor="vecino-website">No completar</label>
        <input id="vecino-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <label className="consent">
        <input type="checkbox" name="consent" required /> Autorizo que EcoCupon use estos datos para avisarme del programa, conforme a la Ley 19.628 y la Ley 21.719.
      </label>

      <div className="form-actions">
        <button className="btn btn--wa" type="submit" disabled={enviando}>
          {enviando ? "Enviando…" : "Avísame cuando llegue"}
        </button>
      </div>

      {result.kind === "ok" && (
        <div className="form-result show ok" role="status" aria-live="polite">
          <p>
            {result.emailSent
              ? "Listo. Te enviamos un correo de confirmación y te avisaremos cuando abramos un programa en tu comuna."
              : "Listo. Te avisaremos al email que dejaste cuando abramos un programa en tu comuna."}
          </p>
        </div>
      )}

      {result.kind === "err" && (
        <div className="form-result show err" role="status" aria-live="polite">
          <p>{result.message} Escríbenos con los mismos datos:</p>
          <a className="btn btn--wa" href={result.waHref} target="_blank" rel="noopener">Enviar por WhatsApp</a>
        </div>
      )}

      <p className="fine">No creamos una cuenta ni descargamos nada en tu teléfono. Solo te avisamos cuando haya un programa cerca.</p>
    </form>
  )
}

function waLink(p: { comuna: string; email: string }) {
  const t = `Hola, quiero participar como vecino en el programa EcoCupon SDR. Comuna: ${p.comuna}. Email: ${p.email}.`
  return `${WA}?text=${encodeURIComponent(t)}`
}