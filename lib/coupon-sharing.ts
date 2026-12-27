type CouponForSharing = {
  id: string
  title: string
  business_name: string
  discount_percentage: number
  coupon_code: string
  logo_url?: string | null
  is_public: boolean
  expires_campaign_at: string | null
}

export function couponSharingData(coupon: CouponForSharing, origin: string, now = Date.now()) {
  if (!coupon.is_public || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(coupon.id)) return null
  if (coupon.expires_campaign_at && !(Date.parse(coupon.expires_campaign_at) > now)) return null

  const url = new URL("/cupon/" + coupon.id, origin).toString()
  const text = coupon.title + " · " + coupon.discount_percentage + "% de descuento en " +
    coupon.business_name + ". Ver y activar cupón: " + url
  const params = new URLSearchParams({
    v: "2",
    coupon: coupon.id,
    title: coupon.title,
    business: coupon.business_name,
    code: coupon.coupon_code,
    discount: String(coupon.discount_percentage),
    url,
    ...(coupon.logo_url ? { logo: coupon.logo_url } : {}),
    layout: "vertical",
  })
  return {
    title: coupon.title,
    text,
    url,
    imagePath: "/api/coupon-image?" + params.toString(),
    fileName: "cupon-" + coupon.id + ".png",
    whatsappUrl: "https://wa.me/?text=" + encodeURIComponent(text),
  }
}

export type CouponSharingData = NonNullable<ReturnType<typeof couponSharingData>>

export async function prepareCouponPng(
  data: Pick<CouponSharingData, "imagePath" | "fileName">,
  signal?: AbortSignal,
  request = fetch,
): Promise<File | null> {
  if (!data.imagePath.startsWith("/api/coupon-image?")) return null
  try {
    const response = await request(data.imagePath, { mode: "same-origin", redirect: "error", signal })
    if (!response.ok || response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "image/png") {
      return null
    }
    const blob = await response.blob()
    return blob.size > 0 ? new File([blob], data.fileName, { type: "image/png" }) : null
  } catch {
    return null
  }
}

type ShareTarget = Partial<Pick<Navigator, "share" | "canShare">>

export function supportsCouponFileShare(target: ShareTarget, file: File) {
  try {
    return typeof target.share === "function" && target.canShare?.({ files: [file] }) === true
  } catch {
    return false
  }
}

export async function openCouponFileShare(
  target: ShareTarget,
  file: File,
  data: CouponSharingData,
): Promise<"opened" | "cancelled" | "unavailable"> {
  if (!supportsCouponFileShare(target, file) || !target.share) return "unavailable"
  try {
    // Run inside the click handler, before waiting on any network request.
    // Embed the canonical URL in the caption; some share targets ignore the url field.
    await target.share({ files: [file], title: data.title, text: data.text })
    return "opened"
  } catch (error) {
    return error instanceof Error && error.name === "AbortError" ? "cancelled" : "unavailable"
  }
}
