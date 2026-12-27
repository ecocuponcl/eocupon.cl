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
 * Artwork aprobado para una campaña piloto de 4Time Repuestos.
 *
 * Esta función existe como medida provisional para el piloto RC1 mientras se
 * implementa el mecanismo general. El camino correcto es que el asistente o el
 * dashboard guarden la imagen final en `generated_image_url`, con lo que esta
 * función queda obsoleta automáticamente para cualquier cupón que ya tenga
 * artwork propio almacenado.
 *
 * TODO (post-RC1): reemplazar por lectura de un campo `approved_artwork_url`
 * en la tabla `coupons`, o por un registro en una tabla `approved_campaigns`,
 * de manera que el artwork se gestione via datos y no via código.
 *
 * Condiciones de activación (todas deben cumplirse):
 *   - Cupón público y vigente
 *   - No tiene `generated_image_url` propio (si lo tiene, `customArtwork` lo usa primero)
 *   - Código, negocio, descuento y título coinciden exactamente con la campaña aprobada
 */
const PILOT_CAMPAIGNS: Array<{
  coupon_id: string
  coupon_code: string
  discount_percentage: number
  business_name: string
  title: string
  artwork: string
  checkout: string
}> = [
  {
    coupon_id: "58f8ebfc-9078-4fb1-886d-9923ef85f70b",
    coupon_code: "HOLA4TIME",
    discount_percentage: 10,
    business_name: "4Timerepuestos.cl",
    title: "Descuento de la primera compra",
    artwork: "/campaigns/4time-hola4time.webp",
    checkout: "https://4timerepuestos.cl/",
  },
]

export function approvedCampaign(coupon: ArtworkCoupon) {
  if (!coupon.is_public) return null
  if (coupon.expires_campaign_at && Date.parse(coupon.expires_campaign_at) <= Date.now()) return null

  const match = PILOT_CAMPAIGNS.find(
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
