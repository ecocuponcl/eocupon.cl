/**
 * POST /api/coupons/share-email
 *
 * Envía el enlace de un cupón público a una dirección de correo usando el
 * proveedor configurado (Resend, Gmail API o SMTP).
 *
 * Solo el dueño del cupón puede compartirlo. El cupón debe ser público y
 * vigente. No envía ni almacena la dirección del destinatario en Supabase.
 *
 * Body: { couponId: string, to: string }
 */
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { sendEmail } from "@/lib/email/send"
import { SITE_URL } from "@/lib/site-url"

export const dynamic = "force-dynamic"
export const maxDuration = 30

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254
}

export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return Response.json({ error: "Solicitud no permitida" }, { status: 403 })

  const body = await req.json().catch(() => null)
  const couponId = typeof body?.couponId === "string" ? body.couponId.trim() : ""
  const to = typeof body?.to === "string" ? body.to.trim().toLowerCase() : ""

  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(couponId))
    return Response.json({ error: "Selecciona un cupón válido" }, { status: 400 })
  if (!isValidEmail(to))
    return Response.json({ error: "Ingresa un correo electrónico válido" }, { status: 400 })

  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return Response.json({ error: "Inicia sesión" }, { status: 401 })

  const admin = createAdminClient()
  if (!admin) return Response.json({ error: "Servicio no disponible" }, { status: 503 })

  const { data: coupon } = await admin
    .from("coupons")
    .select("id,title,business_name,discount_percentage,coupon_code,expires_campaign_at,is_public")
    .eq("id", couponId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (!coupon) return Response.json({ error: "Cupón no encontrado" }, { status: 404 })
  if (!coupon.is_public)
    return Response.json({ error: "El cupón debe ser público para compartirlo por correo" }, { status: 409 })
  if (coupon.expires_campaign_at && Date.parse(coupon.expires_campaign_at) <= Date.now())
    return Response.json({ error: "La promoción ha vencido" }, { status: 409 })

  const url = `${SITE_URL}/cupon/${coupon.id}?canal=email`
  const expires = coupon.expires_campaign_at
    ? ` · Válido hasta ${new Date(coupon.expires_campaign_at).toLocaleDateString("es-CL")}`
    : ""

  const html = `
<p>Hola,</p>
<p>Tienes un cupón de descuento de <strong>${coupon.business_name}</strong>:</p>
<p><strong>${coupon.title}</strong><br/>
${coupon.discount_percentage}% de descuento · Código: <code>${coupon.coupon_code}</code>${expires}</p>
<p><a href="${url}" style="display:inline-block;padding:10px 20px;background:#105a44;color:#fff;border-radius:6px;text-decoration:none">Ver y activar cupón →</a></p>
<p style="font-size:12px;color:#888">Este mensaje fue enviado por un comercio que usa EcoCupon.cl. Para dejar de recibirlo, responde con "baja".</p>
`
  const text = `${coupon.title} · ${coupon.discount_percentage}% de descuento en ${coupon.business_name}. Código: ${coupon.coupon_code}${expires}\n\nVer cupón: ${url}`

  const sent = await sendEmail({
    to,
    subject: `${coupon.discount_percentage}% OFF en ${coupon.business_name} · Cupón EcoCupon`,
    html,
    text,
  })

  if (!sent)
    return Response.json(
      { error: "El correo no pudo enviarse. Verifica la configuración del servidor." },
      { status: 502 },
    )

  return Response.json({ ok: true })
}
