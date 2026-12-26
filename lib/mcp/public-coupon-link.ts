// Only offer links to valid public promotions. Drafts must remain private.
const PUBLIC_ORIGIN = "https://www.ecocupon.cl"
const COUPON_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export function withPublicCouponLink(coupon: unknown, now = Date.now()) {
  if (!coupon || typeof coupon !== "object" || Array.isArray(coupon)) return coupon
  const row = coupon as Record<string, unknown>
  const expiry = row.expires_campaign_at
  const notExpired = expiry === null ||
    (typeof expiry === "string" && Number.isFinite(Date.parse(expiry)) && Date.parse(expiry) > now)
  const publicUrl = row.is_public === true && typeof row.id === "string" &&
    COUPON_ID.test(row.id) && notExpired ? PUBLIC_ORIGIN + "/cupon/" + row.id : null
  return { ...row, public_url: publicUrl }
}
