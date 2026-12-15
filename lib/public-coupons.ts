import type { SupabaseClient } from "@supabase/supabase-js"

export function listPublicCoupons(db: SupabaseClient, limit: number, now = new Date()) {
  return db.from("coupons")
    .select("id,title,business_name,coupon_code,discount_percentage,generated_image_url,is_public,views,shares_count,created_at,expires_campaign_at")
    .eq("is_public", true)
    .or("expires_campaign_at.is.null,expires_campaign_at.gt." + now.toISOString())
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit)
}
