import { createClient } from "@supabase/supabase-js"
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

async function handle(req: Request) {
  if (process.env.ECOCUPON_MCP_ENABLED !== "true") return new Response(null, { status: 404 })
  const auth = req.headers.get("authorization")
  if (!auth?.startsWith("Bearer ")) return new Response(null, { status: 401 })
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: { user } } = await db.auth.getUser(auth.slice(7))
  if (!user) return new Response(null, { status: 401 })
  const fields = "id,title,business_name,discount_percentage,coupon_code,is_public,expires_campaign_at"
  if (req.method === "POST") {
    const payload = await req.json().catch(() => null)
    const {title, business_name, discount_percentage, coupon_code} = payload ?? {}
    if ([title,business_name].some(v => typeof v !== "string" || !v.trim() || v.length > 100)
      || !Number.isInteger(discount_percentage) || discount_percentage < 1 || discount_percentage > 100
      || typeof coupon_code !== "string" || !/^[A-Z0-9_-]{3,32}$/.test(coupon_code))
      return new Response(null, { status: 400 })
    const { data, error } = await db.from("coupons").insert({
      title, business_name, discount_percentage, coupon_code, user_id: user.id, is_public: false, redemption_period: "once", description: "",
    }).select(fields).single()
    return error ? new Response(null, { status: 409 }) : Response.json(data, { status: 201 })
  }
  const params = new URL(req.url).searchParams
  const id = params.get("id")
  if (id !== null) {
    if (!uuid.test(id)) return new Response(null, { status: 400 })
    const { data, error } = await db.from("coupons").select("id,views,shares_count")
      .eq("user_id", user.id).eq("id", id).maybeSingle()
    if (error || !data) return new Response(null, { status: 404 })
    const result = await db.from("redemptions").select("id,coupon_instances!inner(coupon_id)", { count: "exact", head: true }).eq("coupon_instances.coupon_id", id)
    if (result.error) return new Response(null, { status: 503 })
    return Response.json({ ...data, redemptions: result.count })
  }
  const start = Number(params.get("offset") ?? 0)
  if (!Number.isSafeInteger(start) || start < 0 || start > 100000) return new Response(null, { status: 400 })
  const { data, error } = await db.from("coupons").select(fields).eq("user_id", user.id)
    .order("created_at", { ascending: false }).order("id").range(start, start + 24)
  return error ? new Response(null, { status: 503 }) : Response.json(data)
}
export const dynamic = "force-dynamic"
export { handle as GET, handle as POST }
