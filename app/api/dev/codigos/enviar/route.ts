import { NextRequest, NextResponse } from "next/server"
import { createClient as createAdminClient } from "@supabase/supabase-js"
import { createClient as createServerClient } from "@/lib/supabase/server"
import { sendEmail } from "@/lib/email/send"
import { SITE_URL } from "@/lib/site-url"

/**
 * Envía un código de prueba por correo, desde la app (no un `mailto`).
 * Solo la cuenta dueña (DEV_PLAN_EMAIL), igual que el generador.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

async function ownerGuard() {
  const ownerEmail = process.env.DEV_PLAN_EMAIL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!ownerEmail || !serviceKey || !url) {
    return { error: NextResponse.json({ error: "sin configurar" }, { status: 500 }) }
  }

  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: NextResponse.json({ error: "No autenticado" }, { status: 401 }) }
  if ((user.email ?? "").toLowerCase() !== ownerEmail.toLowerCase()) {
    return { error: NextResponse.json({ error: "No autorizado" }, { status: 403 }) }
  }

  const admin = createAdminClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return { admin }
}

export async function POST(req: NextRequest) {
  const guard = await ownerGuard()
  if (guard.error) return guard.error

  const body = (await req.json().catch(() => null)) as { code?: string; to?: string } | null
  const code = (body?.code ?? "").trim().toUpperCase()
  const to = (body?.to ?? "").trim()

  if (!code) return NextResponse.json({ error: "Falta el código" }, { status: 400 })
  if (!EMAIL_RE.test(to)) return NextResponse.json({ error: "Correo inválido" }, { status: 400 })

  const { data: row, error } = await guard.admin!
    .from("plan_codes")
    .select("code, plan, days, used_count, max_uses")
    .eq("code", code)
    .maybeSingle()

  if (error || !row) return NextResponse.json({ error: "Código no encontrado" }, { status: 404 })

  const planLabel = row.plan === "business" ? "Business" : "Pro"
  const url = `${SITE_URL}/dashboard/cuenta`
  const bodyLines = [
    `Te dejo un código para probar EcoCupón ${planLabel} durante ${row.days} días, sin tarjeta.`,
    `Código: ${row.code}`,
    `Actívalo en ${url} → "Código de prueba".`,
  ]

  const html = `<!doctype html><html><body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f6f7f9;margin:0;padding:24px">
  <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:28px">
    <p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6b7280">EcoCupón</p>
    <h1 style="margin:0 0 16px;font-size:20px;color:#111827">Tu código de prueba</h1>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#374151">${bodyLines[0]}</p>
    <p style="margin:0 0 12px;font-size:26px;font-weight:700;letter-spacing:.08em;color:#111827">${row.code}</p>
    <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#374151">Actívalo en tu cuenta, en la sección "Código de prueba".</p>
    <p style="margin:0"><a href="${url}" style="display:inline-block;background:#16a34a;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600">Activar mi código</a></p>
  </div></body></html>`

  const ok = await sendEmail({
    to,
    subject: `Tu código de prueba de EcoCupón (${planLabel}, ${row.days} días)`,
    html,
    text: bodyLines.join("\n"),
  })

  if (!ok) {
    return NextResponse.json(
      { error: "No se pudo enviar. Revisa GMAIL_USER/GMAIL_APP_PASSWORD o RESEND_API_KEY." },
      { status: 502 },
    )
  }

  return NextResponse.json({ ok: true })
}