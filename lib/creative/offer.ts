/**
 * Campos y tipos compartidos de cupón para el módulo Creative.
 *
 * Separado de renderer.ts para que video-jobs.ts no tenga que importar
 * dependencias pesadas (sharp, qrcode) que no necesita.
 */

export const offerFields =
  "id,business_name,title,discount_percentage,description,conditions,coupon_code,logo_url,is_public,expires_campaign_at,redemption_period"

export type Offer = {
  id: string
  business_name: string
  title: string | null
  discount_percentage: number
  is_public: boolean
  expires_campaign_at: string | null
}
