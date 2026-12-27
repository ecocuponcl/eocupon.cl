import { SITE_URL } from "@/lib/site-url"

type ArtworkCoupon = { id: string; title: string; business_name: string | null; coupon_code: string; discount_percentage: number; generated_image_url?: string | null; logo_url?: string | null }

/** Refresh the first-party template without rewriting stored coupons or replacing custom graphics. */
export function couponArtworkUrl(coupon: ArtworkCoupon): string {
  const existing = coupon.generated_image_url
  if (existing) {
    try {
      const parsed = new URL(existing, SITE_URL)
      const canonical = new URL(SITE_URL)
      const isOwn = parsed.origin === canonical.origin || parsed.hostname === "www.ecocupon.cl" || parsed.hostname === "ecocupon.cl" || existing.startsWith("/api/coupon-image?")
      if (!isOwn || parsed.pathname !== "/api/coupon-image") return existing
    } catch { /* fall back to our deterministic template */ }
  }
  const params = new URLSearchParams({ v: "2", title: coupon.title, business: coupon.business_name ?? "", code: coupon.coupon_code, discount: String(coupon.discount_percentage), ...(coupon.logo_url ? { logo: coupon.logo_url } : {}), url: SITE_URL + "/cupon/" + coupon.id + "?canal=qr" })
  return "/api/coupon-image?" + params.toString()
}
