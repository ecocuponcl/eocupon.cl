import nodemailer from "nodemailer"

/**
 * Envío de correo transaccional.
 *
 * El proveedor se elige así:
 *   EMAIL_PROVIDER=resend → API HTTP de Resend (RESEND_API_KEY).
 *   GMAIL_REFRESH_TOKEN presente → Gmail API con OAuth (cuenta de Google).
 *   si no → SMTP de Gmail con contraseña de aplicación (GMAIL_USER +
 *           GMAIL_APP_PASSWORD).
 *
 * Sin credenciales NO envía y devuelve false (no lanza). Así un lead igual se
 * guarda aunque el correo no esté configurado; nunca se simula el envío.
 */

export interface Correo {
  to: string
  subject: string
  html: string
  text: string
}

const TIMEOUT_MS = 15_000

export async function sendEmail(args: Correo): Promise<boolean> {
  if (process.env.EMAIL_PROVIDER === "resend") return enviarPorResend(args)
  if (process.env.GMAIL_REFRESH_TOKEN) return enviarPorGmailApi(args)
  return enviarPorGmail(args)
}

/** Remitente con nombre visible. Se puede sobreescribir con GMAIL_FROM_NAME. */
function remitente(user: string): string {
  const nombre = process.env.GMAIL_FROM_NAME || "Ecocupon.cl"
  return `${nombre} <${user}>`
}

// ---------------------------------------------------------------------------
// Gmail API (OAuth) — sin dependencias: token + messages.send por fetch
// ---------------------------------------------------------------------------
async function enviarPorGmailApi({ to, subject, html, text }: Correo): Promise<boolean> {
  const clientId = process.env.GMAIL_CLIENT_ID
  const clientSecret = process.env.GMAIL_CLIENT_SECRET
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN
  const user = process.env.GMAIL_USER

  if (!clientId || !clientSecret || !refreshToken || !user) {
    console.warn("[email] faltan credenciales de Gmail API (client id/secret/refresh token)")
    return false
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    })

    if (!tokenRes.ok) {
      console.error("[email] Gmail API: token", tokenRes.status, (await tokenRes.text()).slice(0, 300))
      return false
    }

    const { access_token } = (await tokenRes.json()) as { access_token?: string }
    if (!access_token) {
      console.error("[email] Gmail API: sin access_token")
      return false
    }

    const raw = Buffer.from(
      construirMime({ from: remitente(user), to, subject, html, text }),
      "utf8",
    ).toString("base64url")

    const sendRes = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${access_token}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({ raw }),
      },
    )

    if (!sendRes.ok) {
      console.error("[email] Gmail API: envío", sendRes.status, (await sendRes.text()).slice(0, 300))
      return false
    }

    return true
  } catch (err) {
    console.error("[email] Gmail API falló:", err instanceof Error ? err.message : String(err))
    return false
  }
}

function construirMime({
  from,
  to,
  subject,
  html,
  text,
}: {
  from: string
  to: string
  subject: string
  html: string
  text: string
}): string {
  const boundary = `eco_${Math.random().toString(36).slice(2)}`
  // El asunto con acentos debe ir como palabra codificada (RFC 2047).
  const asunto = /^[\x20-\x7E]*$/.test(subject)
    ? subject
    : `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`

  return [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${asunto}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(text, "utf8").toString("base64"),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(html, "utf8").toString("base64"),
    `--${boundary}--`,
    "",
  ].join("\r\n")
}

// ---------------------------------------------------------------------------
// SMTP de Gmail (contraseña de aplicación)
// ---------------------------------------------------------------------------
async function enviarPorGmail({ to, subject, html, text }: Correo): Promise<boolean> {
  const user = process.env.GMAIL_USER
  const pass = process.env.GMAIL_APP_PASSWORD

  if (!user || !pass) {
    console.warn("[email] GMAIL_USER o GMAIL_APP_PASSWORD sin configurar: no se envía correo")
    return false
  }

  const transporte = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  })

  try {
    // Gmail reescribe el remitente si no es la cuenta autenticada.
    await transporte.sendMail({ from: remitente(user), to, subject, html, text })
    return true
  } catch (err) {
    console.error("[email] Gmail falló:", err instanceof Error ? err.message : String(err))
    return false
  } finally {
    transporte.close()
  }
}

// ---------------------------------------------------------------------------
// Resend (API HTTP)
// ---------------------------------------------------------------------------
async function enviarPorResend({ to, subject, html, text }: Correo): Promise<boolean> {
  const key = process.env.RESEND_API_KEY
  const from = process.env.LEADS_EMAIL_FROM || "Ecocupon.cl Recicla <no-reply@ecocupon.cl>"

  if (!key) {
    console.warn("[email] RESEND_API_KEY no configurada: no se envía correo")
    return false
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      // Sin timeout, un cuelgue de Resend retiene la función hasta el límite de Vercel.
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
    })

    if (!res.ok) {
      const detail = await res.text().catch(() => "")
      console.error("[email] Resend respondió", res.status, detail.slice(0, 300))
      return false
    }

    return true
  } catch (err) {
    console.error("[email] fallo de red:", err instanceof Error ? err.message : String(err))
    return false
  }
}
