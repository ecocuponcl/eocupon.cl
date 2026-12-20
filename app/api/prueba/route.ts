import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { sendEmail } from "@/lib/email/send"
import { trialUuid } from "@/lib/trial/navigation"
import { trialAllowsEmail, trialCampaignLimit } from "@/lib/trial/config"
import { isTrialPlan, TRIAL_LABELS } from "@/lib/trial/plans"

const messages: Record<string, [number, string]> = {
  unverified: [403, "Primero confirma tu correo en Ecocupon.cl."],
  bad_ref: [400, "Ese enlace de invitación no está disponible."],
  duplicate_ref: [409, "Esta cuenta ya confirmó una invitación."],
  no_referral: [400, "Primero solicita el cupón con tu correo verificado."],
  invalid_plan: [400, "Elige Pro o Business."],
  plan_selected: [409, "Ya solicitaste un cupón para otro plan. Usa ese cupón o espera a que venza."],
  campaign_full: [409, "Ya no quedan cupos disponibles para esta prueba."],
  active_plan: [409, "Este cupón es para cuentas sin un plan de pago activo."],
  redeemed: [409, "Ya activaste tu cupón de prueba."],
  cooldown: [429, "El cupón se solicitó hace poco. Espera 2 minutos antes de pedirlo de nuevo."],
  invalid_coupon: [400, "El código no es válido para esta cuenta o ya venció."],
  no_profile: [409, "Todavía no podemos activar el beneficio en tu cuenta."],
}

const reply = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } })

export async function POST(req: NextRequest) {
  const limit = trialCampaignLimit()
  if (!limit) return reply({ error: "Piloto no disponible." }, 404)
  const host = req.headers.get("host")
  const origin = req.headers.get("origin")
  const expected = host ? req.nextUrl.protocol + "//" + host : null
  if (!expected || origin !== expected) return reply({ error: "Origen no permitido." }, 403)
  if (!req.headers.get("content-type")?.startsWith("application/json")) return reply({ error: "Solicitud inválida." }, 415)
  const body = await req.json().catch(() => null)
  const action = body?.action
  if (!["status", "start", "accept", "issue", "redeem"].includes(action)) return reply({ error: "Solicitud inválida." }, 400)
  const ref = body?.ref, code = body?.code, plan = body?.plan
  if (action === "issue" && !isTrialPlan(plan)) return reply({ error: messages.invalid_plan[1] }, 400)
  if ((action === "accept" && (typeof ref !== "string" || !trialUuid.test(ref))) ||
      (action === "redeem" && (typeof code !== "string" || !trialUuid.test(code.trim())))) {
    return reply({ error: "El enlace o código no es válido." }, 400)
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return reply({ error: "Inicia sesión en Ecocupon.cl para continuar." }, 401)
  if (!trialAllowsEmail(user.email)) return reply({ error: "Piloto no disponible." }, 404)
  if (!user.email || !user.email_confirmed_at) return reply({ error: messages.unverified[1] }, 403)

  const admin = createAdminClient()
  if (!admin) return reply({ error: "Piloto no disponible." }, 503)
  const rpc = (name: string, rid: string | null = null, coupon: string | null = null) =>
    admin.rpc("ecocupon_referral_trial", { p_user: user.id, p_action: name, p_ref: rid, p_coupon: coupon,
      p_plan: name === "issue" && isTrialPlan(plan) ? plan : null, p_limit: limit })
  const result = await rpc(action, action === "accept" ? ref : null, action === "redeem" ? code.trim() : null)
  if (result.error || !result.data) return reply({ error: "No pudimos completar la solicitud. Intenta de nuevo." }, 503)
  const data = result.data
  if (!data.ok) {
    const [status, error] = messages[data.reason as string] ?? [400, "No pudimos completar la solicitud."]
    return reply({ error }, status)
  }

  if (action === "issue") {
    if (typeof data.code !== "string" || !trialUuid.test(data.code) ||
        data.email !== user.email.trim().toLowerCase()) return reply({ error: "Confirma el correo actual de tu cuenta." }, 409)
    const issuedPlan: unknown = data.plan
    if (!isTrialPlan(issuedPlan)) return reply({ error: "No pudimos preparar el cupón." }, 503)
    const label = TRIAL_LABELS[issuedPlan]
    const expires = new Date(data.expires_at)
    if (!Number.isFinite(expires.getTime())) return reply({ error: "No pudimos preparar el cupón." }, 503)
    const deadline = new Intl.DateTimeFormat("es-CL", { dateStyle: "long", timeStyle: "short", timeZone: "America/Santiago" }).format(expires)
    const lines = [
      "Tu cupón te da 30 días de Ecocupon.cl " + label + ", sin tarjeta ni renovación automática.",
      "Tu código personal: " + data.code,
      "Actívalo en https://www.ecocupon.cl/prueba con esta misma cuenta. Vence el " + deadline + " (hora de Santiago).",
    ]
    let sent = false
    try {
      sent = await sendEmail({ to: data.email, subject: "Tu cupón de 30 días de Ecocupon.cl " + label, text: lines.join("\n\n"),
        html: "<p>" + lines[0] + "</p><p><strong>" + data.code + "</strong></p><p><a href=\"https://www.ecocupon.cl/prueba\">Activar mi cupón</a> con esta misma cuenta. Vence el " + deadline + " (hora de Santiago).</p>" })
    } catch { /* Delivery failure must never look like a sent email. */ }
    if (!sent) {
      return reply({ error: "No pudimos enviar el correo. Vuelve a intentarlo en 2 minutos." }, 502)
    }
    return reply({ ok: true, sent: true, plan: issuedPlan })
  }

  return reply({ ok: true, ref: data.ref ?? null, confirmed: data.confirmed === true,
    activeUntil: data.active_until ?? null, plan: isTrialPlan(data.plan) ? data.plan : null, accepted: data.accepted === true })
}
