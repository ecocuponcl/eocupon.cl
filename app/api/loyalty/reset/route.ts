import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

/**
 * Reinicia la tarjeta de premios de una instancia: el comerciante ya entregó el
 * premio y el cliente parte una tarjeta nueva.
 *
 * Toda la lógica (verificar dueño + marcar `loyalty_reset_at` con el reloj de la
 * base) vive en la RPC `reset_loyalty_card`. Así el reinicio y los sellos usan
 * el mismo reloj y no depende del del servidor de la app.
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

  const { data, error } = await supabase.rpc("reset_loyalty_card", {
    p_instance_id: instanceId,
  })

  if (error) {
    console.error("[loyalty/reset]", error.message)
    return NextResponse.json({ error: "No se pudo reiniciar la tarjeta" }, { status: 500 })
  }

  if (!data) {
    return NextResponse.json({ error: "Sin permiso para esta tarjeta" }, { status: 403 })
  }

  return NextResponse.json({ ok: true })
}