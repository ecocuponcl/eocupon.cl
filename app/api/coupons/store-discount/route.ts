/**
 * POST /api/coupons/store-discount
 *
 * Confirmación manual del comercio: ya creó en Jumpseller la promoción con el
 * código de Ecocupon (mismo código, vigencia y topes elegidos por él). No
 * modifica precios ni crea descuentos automáticamente: solo marca el estado
 * para que el panel y los asistentes reporten la verdad operativa.
 */
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return Response.json({ error: "Solicitud no permitida" }, { status: 403 })
  const body = await req.json().catch(() => null)
  const couponId = typeof body?.couponId === "string" ? body.couponId : ""
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(couponId))
    return Response.json({ error: "Selecciona un cupón válido" }, { status: 400 })

  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return Response.json({ error: "Inicia sesión" }, { status: 401 })

  const admin = createAdminClient()
  if (!admin) return Response.json({ error: "Servicio no disponible" }, { status: 503 })

  const { data: coupon } = await admin
    .from("coupons")
    .select("id,user_id,coupon_code,store_discount_state")
    .eq("id", couponId)
    .eq("user_id", user.id)
    .maybeSingle()
  if (!coupon) return Response.json({ error: "Cupón no encontrado" }, { status: 404 })

  const { error } = await admin
    .from("coupons")
    .update({ store_discount_state: "confirmed_in_store" })
    .eq("id", couponId)
    .eq("user_id", user.id)
    .in("store_discount_state", ["pending_config", "confirmed_in_store"])
  if (error) return Response.json({ error: "No se pudo guardar la confirmación" }, { status: 503 })

  return Response.json({ ok: true, state: "confirmed_in_store", coupon_code: coupon.coupon_code })
}
