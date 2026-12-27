import { SITE_URL } from "@/lib/site-url"

type ArtworkCoupon = { id: string; title: string; business_name: string | null; coupon_code: string; discount_percentage: number; generated_image_url?: string | null; logo_url?: string | null; is_public?: boolean; expires_campaign_at?: string | null }

/** Pilot artwork explicitly supplied for this exact public campaign. Do not reuse for other offers. */
export function approvedCampaign(coupon: ArtworkCoupon) {
  if (coupon.id !== "58f8ebfc-9078-4fb1-886d-9923ef85f70b" || coupon.is_public !== true ||
      coupon.coupon_code !== "HOLA4TIME" || coupon.discount_percentage !== 10 ||
      coupon.title !== "Descuento de la primera compra" || coupon.business_name !== "4Timerepuestos.cl" ||
      !coupon.expires_campaign_at || Date.parse(coupon.expires_campaign_at) <= Date.now()) return null
  return { artwork: "/campaigns/4time-hola4time.webp", checkout: "https://4timerepuestos.cl/" }
}
export function customArtwork(coupon: ArtworkCoupon): string | null {
  const existing = coupon.generated_image_url
  if (existing) {
    try {
      const parsed = new URL(existing, SITE_URL)
      if (parsed.protocol === "https:" && parsed.pathname !== "/api/coupon-image") return existing
    } catch { /* use fallback */ }
  }
  return approvedCampaign(coupon)?.artwork ?? null
}

/** Refresh the first-party template without rewriting stored coupons or replacing custom graphics. */
export function couponArtworkUrl(coupon: ArtworkCoupon): string {
  const custom = customArtwork(coupon)
  if (custom) return custom
  const params = new URLSearchParams({ v: "2", coupon: coupon.id, title: coupon.title, business: coupon.business_name ?? "", code: coupon.coupon_code, discount: String(coupon.discount_percentage), ...(coupon.logo_url ? { logo: coupon.logo_url } : {}), url: SITE_URL + "/cupon/" + coupon.id + "?canal=qr" })
  return "/api/coupon-image?" + params.toString()
}
