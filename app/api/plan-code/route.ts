import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

/**
 * Canjea un código de prueba de plan. Requiere sesión: el código se aplica a la
 * cuenta autenticada. Toda la lógica vive en la RPC `redeem_plan_code`, que
 * corre con privilegios y extiende el plan sin pasar por Flow.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: "Inicia sesión para canjear el código." }, { status: 401 })
  }

  const body = (await req.json().catch(() => null)) as { code?: string } | null
  const code = (body?.code ?? "").trim()

  if (!code) {
    return NextResponse.json({ error: "Escribe el código." }, { status: 400 })
  }

  const { data, error } = await supabase.rpc("redeem_plan_code", { p_code: code })

  if (error) {
    console.error("[plan-code] fallo la RPC:", error.message)
    return NextResponse.json({ error: "No se pudo canjear el código." }, { status: 500 })
  }

  const result = data as {
    ok: boolean
    reason?: string
    plan?: string
    plan_ends_at?: string
  }

  if (!result?.ok) {
    const messages: Record<string, string> = {
      not_found: "Ese código no existe.",
      expired: "Ese código ya venció.",
      exhausted: "Ese código ya se usó todas las veces permitidas.",
      not_authenticated: "Inicia sesión para canjear el código.",
    }
    return NextResponse.json(
      { error: messages[result?.reason ?? ""] ?? "Código inválido." },
      { status: 400 },
    )
  }

  return NextResponse.json({
    ok: true,
    plan: result.plan,
    plan_ends_at: result.plan_ends_at,
  })
}
