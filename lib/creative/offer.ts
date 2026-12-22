import { createHash } from "node:crypto"

export const offerFields = "id,business_name,title,discount_percentage,description,conditions,coupon_code,logo_url,is_public,expires_campaign_at,redemption_period"
export type Offer = {
  id: string
  business_name: string
  title: string | null
  discount_percentage: number
  is_public: boolean
  expires_campaign_at: string | null
}
export const hash = (value: string) => createHash("sha256").update(value).digest("hex")
export const fingerprint = (offer: Offer) =>
  hash(JSON.stringify(offer, Object.keys(offer).sort()))
export function publishable(offer: Offer) {
  return offer.is_public && (!offer.expires_campaign_at ||
    Date.parse(offer.expires_campaign_at) > Date.now())
}
