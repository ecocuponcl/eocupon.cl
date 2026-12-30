import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { buildWalletSaveUrl, isWalletAvailable } from "@/lib/wallet/google"

/**
 * GET /api/wallet/link?instance_id=<uuid>
 *
 * Genera el enlace "Añadir a Google Wallet" para la tarjeta de premios de un
 * consumidor. No requiere sesión del consumidor: el instanceId actúa como
 * capacidad (igual que las demás URLs de instancia).
 *
 * Respuesta exitosa:
 *   { url: "https://pay.google.com/gp/v/save/<jwt>" }
 *
 * Respuesta sin credenciales configuradas:
 *   { available: false, reason: "no_credentials" }   HTTP 503
 *
 * Respuesta de error:
 *   { error: "..." }   HTTP 4xx
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest) {
  if (!isWalletAvailable()) {
    return NextResponse.json(
      {
        available: false,
        reason: "no_credentials",
        message:
          "Las credenciales de Google Wallet no están configuradas. " +
          "Añade GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_SERVICE_EMAIL y " +
          "GOOGLE_WALLET_PRIVATE_KEY a las variables de entorno.",
      },
      { status: 503 },
    )
  }

  const instanceId = req.nextUrl.searchParams.get("instance_id") ?? ""
  if (!UUID_RE.test(instanceId)) {
    return NextResponse.json({ error: "instance_id inválido" }, { status: 400 })
  }

  const admin = createAdminClient()
  const supabase = await createClient()
  const reader = admin ?? supabase

  // Leer la instancia y el cupón asociado
  const { data: instance, error: instErr } = await reader
    .from("coupon_instances")
    .select(`
      id,
      consumer_name,
      is_active,
      loyalty_reset_at,
      coupon_id,
      coupons (
        id,
        title,
        business_name,
        logo_url,
        loyalty_goal,
        loyalty_prize
      )
    `)
    .eq("id", instanceId)
    .maybeSingle()

  if (instErr || !instance || !instance.is_active) {
    return NextResponse.json({ error: "Instancia no encontrada o inactiva" }, { status: 404 })
  }

  const coupon = instance.coupons as unknown as {
    id: string
    title: string
    business_name: string
    logo_url: string | null
    loyalty_goal: number | null
    loyalty_prize: string | null
  }

  if (!coupon?.loyalty_goal) {
    return NextResponse.json(
      { error: "Este cupón no es una tarjeta de premios" },
      { status: 400 },
    )
  }

  // Contar sellos actuales
  let stamps = 0
  if (admin) {
    let query = admin
      .from("redemptions")
      .select("id", { count: "exact", head: true })
      .eq("instance_id", instanceId)
    if (instance.loyalty_reset_at) {
      query = query.gt("redeemed_at", instance.loyalty_reset_at)
    }
    const { count } = await query
    stamps = count ?? 0
  }

  const saveUrl = buildWalletSaveUrl({
    couponId:     coupon.id,
    instanceId:   instance.id,
    consumerName: instance.consumer_name,
    businessName: coupon.business_name,
    programName:  coupon.title,
    logoUrl:      coupon.logo_url,
    stamps,
    goal:         coupon.loyalty_goal,
    prize:        coupon.loyalty_prize,
  })

  if (!saveUrl) {
    return NextResponse.json({ error: "No se pudo generar el enlace" }, { status: 500 })
  }

  // Cache corto: los sellos cambian, el enlace debe ser fresco
  return NextResponse.json(
    { url: saveUrl, stamps, goal: coupon.loyalty_goal },
    { headers: { "Cache-Control": "private, max-age=60, stale-while-revalidate=120" } },
  )
}
