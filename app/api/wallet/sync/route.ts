import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { syncWalletStamps, isWalletAvailable } from "@/lib/wallet/google"

/**
 * POST /api/wallet/sync
 *
 * Sincroniza los sellos de un LoyaltyObject en Google Wallet después de un canje.
 * Requiere sesión autenticada del comerciante (misma sesión que /api/redeem).
 *
 * Body: { instance_id: string }
 *
 * Esta ruta es una operación best-effort: si Google Wallet no está disponible
 * o el consumidor aún no guardó la tarjeta, retorna { ok: false } sin error
 * crítico, ya que la fuente de verdad es Supabase.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: NextRequest) {
  if (!isWalletAvailable()) {
    return NextResponse.json({ ok: false, reason: "no_credentials" }, { status: 503 })
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 })
  }

  let body: { instance_id?: string }
  try { body = await req.json() } catch {
    return NextResponse.json({ error: "Body inválido" }, { status: 400 })
  }

  const instanceId = (body.instance_id ?? "").trim()
  if (!UUID_RE.test(instanceId)) {
    return NextResponse.json({ error: "instance_id inválido" }, { status: 400 })
  }

  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ ok: false, reason: "no_admin_client" }, { status: 500 })
  }

  // Verificar que el comerciante autenticado es el dueño del cupón
  const { data: instance } = await admin
    .from("coupon_instances")
    .select(`
      id,
      consumer_name,
      loyalty_reset_at,
      coupons ( id, user_id, title, loyalty_goal, loyalty_prize )
    `)
    .eq("id", instanceId)
    .maybeSingle()

  if (!instance) {
    return NextResponse.json({ error: "Instancia no encontrada" }, { status: 404 })
  }

  const coupon = instance.coupons as unknown as {
    id: string; user_id: string; title: string
    loyalty_goal: number | null; loyalty_prize: string | null
  }

  if (coupon.user_id !== user.id) {
    return NextResponse.json({ error: "Sin permiso" }, { status: 403 })
  }

  if (!coupon.loyalty_goal) {
    return NextResponse.json({ ok: false, reason: "not_loyalty" })
  }

  // Contar sellos actuales
  let query = admin
    .from("redemptions")
    .select("id", { count: "exact", head: true })
    .eq("instance_id", instanceId)
  if (instance.loyalty_reset_at) {
    query = query.gt("redeemed_at", instance.loyalty_reset_at)
  }
  const { count } = await query
  const stamps = count ?? 0

  const synced = await syncWalletStamps({
    couponId:     coupon.id,
    instanceId:   instance.id,
    consumerName: instance.consumer_name,
    stamps,
    goal:         coupon.loyalty_goal,
    prize:        coupon.loyalty_prize,
  })

  return NextResponse.json({ ok: synced, stamps, goal: coupon.loyalty_goal })
}
