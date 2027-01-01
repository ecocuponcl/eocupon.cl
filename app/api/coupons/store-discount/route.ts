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
import { api, Failure } from "@/lib/connect/providers"
import { token } from "@/lib/connect/service"
import { assessStorePromotion } from "@/lib/connect/promotion-verification"

export const dynamic = "force-dynamic"
export const maxDuration = 60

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
    .select("id,user_id,coupon_code,store_discount_state,discount_percentage,expires_campaign_at")
    .eq("id", couponId)
    .eq("user_id", user.id)
    .maybeSingle()
  if (!coupon) return Response.json({ error: "Cupón no encontrado" }, { status: 404 })
  if (coupon.discount_percentage === 0) return Response.json({ error: "La tarjeta de premios no aplica descuentos en la tienda" }, { status: 409 })

  const { data: linked, error: linkError } = await admin.from("connect_offers")
    .select("product_id").eq("coupon_id",couponId).maybeSingle()
  if (linkError) return Response.json({ error: "No se pudo revisar el producto" }, { status: 503 })
  if (!linked) return Response.json({ error: "Vincula un producto de tu tienda antes de confirmar" }, { status: 409 })
  const { data: product, error: productError } = await admin.from("connect_products")
    .select("account_id,external_id").eq("id",linked.product_id).maybeSingle()
  if (productError) return Response.json({ error: "No se pudo revisar el producto" }, { status: 503 })
  if (!product) return Response.json({ error: "Producto no disponible" }, { status: 409 })
  const { data: account, error: accountError } = await admin.from("connect_accounts")
    .select("id,owner_id,provider,external_id,secret").eq("id",product.account_id).eq("provider","jumpseller").eq("owner_id",user.id).maybeSingle()
  if (accountError) return Response.json({ error: "No se pudo revisar la tienda" }, { status: 503 })
  if (!account) return Response.json({ error: "Conecta tu tienda antes de confirmar" }, { status: 409 })
  if (body?.verify === true) {
    try {
      const credentials = await token({ ...account, provider: "jumpseller" })
      const records: unknown[] = []
      let complete = false
      for (let page = 1; page <= 3; page++) {
        const batch = await api("jumpseller", credentials.token, "promotions.json?limit=200&page=" + page)
        if (!Array.isArray(batch)) throw new Error("Respuesta inválida")
        records.push(...batch)
        if (batch.length < 200) { complete = true; break }
      }
      if (!complete) return Response.json({ error: "El listado supera el límite de verificación. Revisa la promoción en la tienda." }, { status: 409 })
      const result = assessStorePromotion(records, {
        code: coupon.coupon_code, productId: String(product.external_id),
        discount: coupon.discount_percentage, expiresAt: coupon.expires_campaign_at,
      })
      return Response.json({ ok: true, ...result, state: coupon.store_discount_state })
    } catch (e) {
      if (e instanceof Failure && (e.status === 401 || e.status === 502))
        return Response.json({ error: "La tienda no permitió consultar promociones. Se requiere autorización read_promotions; no se ha cambiado tu conexión." }, { status: 403 })
      return Response.json({ error: "No se pudo comprobar la promoción. No se cambió ningún descuento." }, { status: 503 })
    }
  }
  if (coupon.store_discount_state === "order_associated")
    return Response.json({ ok: true, state: "order_associated", coupon_code: coupon.coupon_code })

  const { data: updated, error } = await admin
    .from("coupons")
    .update({ store_discount_state: "confirmed_in_store" })
    .eq("id", couponId)
    .eq("user_id", user.id)
    .in("store_discount_state", ["pending_config", "confirmed_in_store"])
    .select("id").maybeSingle()
  if (error) return Response.json({ error: "No se pudo guardar la confirmación" }, { status: 503 })

  if (!updated) return Response.json({ error: "La promoción cambió. Actualiza la página." }, { status: 409 })

  return Response.json({ ok: true, state: "confirmed_in_store", coupon_code: coupon.coupon_code })
}
