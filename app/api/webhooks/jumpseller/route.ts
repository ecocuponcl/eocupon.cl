/**
 * POST /api/webhooks/jumpseller
 *
 * Conciliación de pedidos con el código de Ecocupon. EcoCupon administra la
 * campaña; la tienda conserva pedidos, checkout y pagos. Este webhook solo
 * registra (idempotentemente, por order_id) que un pedido usó el código y
 * actualiza coupons.store_discount_state a 'order_associated'. Un pedido no se
 * presenta como canje validado: eso sigue midiéndose en redemptions.
 *
 * Seguridad: apagado (503) hasta fijar JUMPSELLER_WEBHOOK_SECRET; exige firma
 * HMAC-SHA256 hex del cuerpo crudo en 'jumpseller-signature' (o
 * 'x-jumpseller-signature') y solo acepta cupones cuyo dueño tiene Jumpseller
 * conectado en Ecocupon.
 */
import { createAdminClient } from "@/lib/supabase/admin"
import { createHmac, timingSafeEqual } from "node:crypto"

export const dynamic = "force-dynamic"

function json(body: unknown, status = 200) {
  return Response.json(body, { status })
}

export async function POST(req: Request) {
  const secret = process.env.JUMPSELLER_WEBHOOK_SECRET
  if (!secret) return json({ error: "Webhook deshabilitado" }, 503)

  const raw = await req.text()
  const signature =
    req.headers.get("jumpseller-signature") ??
    req.headers.get("x-jumpseller-signature") ??
    ""
  const digest = createHmac("sha256", secret).update(raw, "utf8").digest("hex")
  const a = Buffer.from(signature)
  const b = Buffer.from(digest)
  if (signature.length !== digest.length || !timingSafeEqual(a, b))
    return json({ error: "Firma inválida" }, 401)

  let payload: any
  try { payload = JSON.parse(raw) } catch { return json({ error: "JSON inválido" }, 400) }

  const orderId =
    payload?.order?.id ?? payload?.order_id ?? payload?.id ?? null
  const code =
    payload?.order?.coupon_code ??
    payload?.order?.coupon?.code ??
    payload?.coupon_code ??
    payload?.code ?? null
  if (typeof orderId !== "string" || !orderId.trim() || orderId.length > 64)
    return json({ error: "Pedido no identificable" }, 400)
  if (typeof code !== "string" || !/^[A-Z0-9_-]{3,32}$/.test(code))
    return json({ error: "Código de cupón ausente o inválido" }, 400)

  const admin = createAdminClient()
  if (!admin) return json({ error: "Servicio no disponible" }, 503)

  // Cupón con ese código cuyo dueño tiene Jumpseller conectado.
  const { data: coupon } = await admin
    .from("coupons")
    .select("id,user_id")
    .eq("coupon_code", code)
    .limit(2)
  const candidates = coupon ?? []
  let matched: { id: string } | null = null
  for (const row of candidates) {
    const { data: account } = await admin
      .from("connect_accounts")
      .select("id")
      .eq("owner_id", row.user_id)
      .eq("provider", "jumpseller")
      .maybeSingle()
    if (account) { matched = row; break }
  }
  if (!matched) return json({ ok: true, matched: false, order_id: orderId })

  // Idempotencia por order_id: un reenvío no duplica el registro.
  const { error: insertError } = await admin
    .from("coupon_store_orders")
    .upsert({ order_id: orderId, coupon_id: matched.id }, { ignoreDuplicates: true })
  if (insertError) return json({ error: "No se pudo registrar el pedido" }, 503)

  const { error: stateError } = await admin
    .from("coupons")
    .update({ store_discount_state: "order_associated" })
    .eq("id", matched.id)
  if (stateError) return json({ error: "No se pudo actualizar el estado" }, 503)

  return json({ ok: true, matched: true, order_id: orderId, coupon_id: matched.id })
}

export function GET() {
  return json({ error: "Método no permitido" }, 405)
}
