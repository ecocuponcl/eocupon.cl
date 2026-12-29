import { SITE_URL } from "@/lib/site-url"

type ArtworkCoupon = {
  id: string
  title: string
  business_name: string | null
  coupon_code: string
  discount_percentage: number
  generated_image_url?: string | null
  logo_url?: string | null
  is_public?: boolean
  expires_campaign_at?: string | null
}

/**
 * Campañas con artwork aprobado servido desde el repo.
 *
 * Mecanismo provisional: el camino correcto es que el asistente o el dashboard
 * guarden la imagen final en `generated_image_url`, con lo que este registro
 * queda obsoleto automáticamente para cualquier cupón con artwork propio.
 *
 * TODO (post-RC1): reemplazar por lectura de un campo `approved_artwork_url`
 * en la tabla `coupons`, o por un registro en una tabla `approved_campaigns`,
 * de manera que el artwork se gestione via datos y no via código.
 *
 * Condiciones de activación (todas deben cumplirse):
 *   - Cupón público y vigente
 *   - No tiene `generated_image_url` propio (si lo tiene, `customArtwork` lo usa primero)
 *   - Código, negocio, descuento y título coinciden exactamente con la campaña registrada
 */
const APPROVED_CAMPAIGNS: Array<{
  coupon_id: string
  coupon_code: string
  discount_percentage: number
  business_name: string
  title: string
  artwork: string
  checkout: string
}> = []

export function approvedCampaign(coupon: ArtworkCoupon) {
  if (!coupon.is_public) return null
  if (coupon.expires_campaign_at && Date.parse(coupon.expires_campaign_at) <= Date.now()) return null

  const match = APPROVED_CAMPAIGNS.find(
    (c) =>
      c.coupon_id === coupon.id &&
      c.coupon_code === coupon.coupon_code &&
      c.discount_percentage === coupon.discount_percentage &&
      c.business_name === coupon.business_name &&
      c.title === coupon.title,
  )
  return match ? { artwork: match.artwork, checkout: match.checkout } : null
}

export function customArtwork(coupon: ArtworkCoupon): string | null {
  const existing = coupon.generated_image_url
  if (existing) {
    try {
      const parsed = new URL(existing, SITE_URL)
      if (parsed.protocol === "https:" && parsed.pathname !== "/api/coupon-image") return existing
    } catch {
      /* use fallback */
    }
  }
  return approvedCampaign(coupon)?.artwork ?? null
}

/** Refresh the first-party template without rewriting stored coupons or replacing custom graphics. */
export function couponArtworkUrl(coupon: ArtworkCoupon): string {
  const custom = customArtwork(coupon)
  if (custom) return custom
  const params = new URLSearchParams({
    v: "2",
    coupon: coupon.id,
    title: coupon.title,
    business: coupon.business_name ?? "",
    code: coupon.coupon_code,
    discount: String(coupon.discount_percentage),
    ...(coupon.logo_url ? { logo: coupon.logo_url } : {}),
    url: SITE_URL + "/cupon/" + coupon.id + "?canal=qr",
  })
  return "/api/coupon-image?" + params.toString()
}
