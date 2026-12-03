import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"

/**
 * Reinicia la tarjeta de premios de una instancia: el comerciante ya entregó el
 * premio y el cliente parte una tarjeta nueva. Los sellos anteriores dejan de
 * contar (se guarda `loyalty_reset_at = now()`).
 *
 * Requiere sesión y que el cupón de la instancia sea del comerciante autenticado.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 })
  }

  const body = (await req.json().catch(() => null)) as { instance_id?: string } | null
  const instanceId = (body?.instance_id ?? "").trim()

  if (!UUID_RE.test(instanceId)) {
    return NextResponse.json({ error: "instance_id inválido" }, { status: 400 })
  }

  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ error: "Servidor sin configurar" }, { status: 500 })
  }

  const { data: instance, error: readError } = await admin
    .from("coupon_instances")
    .select("id, coupons ( user_id )")
    .eq("id", instanceId)
    .maybeSingle()

  if (readError || !instance) {
    return NextResponse.json({ error: "Instancia no encontrada" }, { status: 404 })
  }

  const coupon = instance.coupons as unknown as { user_id: string } | null
  if (!coupon || coupon.user_id !== user.id) {
    return NextResponse.json({ error: "Sin permiso para esta tarjeta" }, { status: 403 })
  }

  const { error } = await admin
    .from("coupon_instances")
    .update({ loyalty_reset_at: new Date().toISOString() })
    .eq("id", instanceId)

  if (error) {
    console.error("[loyalty/reset]", error.message)
    return NextResponse.json({ error: "No se pudo reiniciar la tarjeta" }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
