import { sendEmail } from "@/lib/email/send"

export interface MerchantNotice {
  to: string
  subject: string
  heading: string
  body: string[]
  cta?: { label: string; url: string }
}

/**
 * Aviso al comercio por correo. Nunca lanza: el canje ya quedó registrado y un
 * fallo de correo no debe romperlo. Devuelve si se pudo enviar.
 */
export async function notifyMerchant(n: MerchantNotice): Promise<boolean> {
  const urls = n.cta ? [n.cta] : []

  const html = `<!doctype html><html><body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f6f7f9;margin:0;padding:24px">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;padding:28px">
    <p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6b7280">EcoCupón</p>
    <h1 style="margin:0 0 16px;font-size:20px;color:#111827">${escapeHtml(n.heading)}</h1>
    ${n.body.map((p) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#374151">${escapeHtml(p)}</p>`).join("")}
    ${urls
      .map(
        (c) =>
          `<p style="margin:20px 0 0"><a href="${escapeHtml(c.url)}" style="display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600">${escapeHtml(c.label)}</a></p>`,
      )
      .join("")}
    <p style="margin:24px 0 0;font-size:12px;color:#9ca3af">Te escribe EcoCupón porque tienes un cupón activo. Responde este correo si quieres dejar de recibir avisos.</p>
  </div>
</body></html>`

  const text = [n.heading, "", ...n.body, ...urls.map((c) => `${c.label}: ${c.url}`)].join("\n")

  try {
    return await sendEmail({ to: n.to, subject: n.subject, html, text })
  } catch (err) {
    console.error("[notify] no se pudo enviar:", err instanceof Error ? err.message : String(err))
    return false
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}
