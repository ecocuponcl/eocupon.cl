import { NextRequest, NextResponse } from "next/server"
import { createClient as createAdminClient } from "@supabase/supabase-js"
import { createClient as createServerClient } from "@/lib/supabase/server"

/**
 * Generador de códigos de prueba de plan. Solo para la cuenta dueña
 * (DEV_PLAN_EMAIL), igual que /api/dev/plan. La escritura va con service role
 * porque `plan_codes` está revocada para anon/authenticated.
 *
 * GET  → lista los códigos
 * POST → crea uno nuevo { plan, days, max_uses, note }
 */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // sin caracteres ambiguos

function newCode(): string {
  let body = ""
  for (let i = 0; i < 6; i++) body += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  return `ECO-${body}`
}

async function ownerGuard() {
  const ownerEmail = process.env.DEV_PLAN_EMAIL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL

  if (!ownerEmail || !serviceKey || !url) {
    return { error: NextResponse.json({ error: "generador sin configurar" }, { status: 500 }) }
  }

  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { error: NextResponse.json({ error: "No autenticado" }, { status: 401 }) }
  }
  if ((user.email ?? "").toLowerCase() !== ownerEmail.toLowerCase()) {
    return { error: NextResponse.json({ error: "No autorizado" }, { status: 403 }) }
  }

  const admin = createAdminClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return { admin, userId: user.id }
}

export async function GET() {
  const guard = await ownerGuard()
  if (guard.error) return guard.error

  const { data, error } = await guard.admin!
    .from("plan_codes")
    .select("code, plan, days, max_uses, used_count, expires_at, note, created_at")
    .order("created_at", { ascending: false })
    .limit(100)

  if (error) {
    console.error("[dev/codigos] listado:", error.message)
    return NextResponse.json({ error: "No se pudo listar" }, { status: 500 })
  }

  return NextResponse.json({ codes: data ?? [] })
}

export async function POST(req: NextRequest) {
  const guard = await ownerGuard()
  if (guard.error) return guard.error

  const body = (await req.json().catch(() => null)) as {
    plan?: string
    days?: number
    max_uses?: number
    note?: string
  } | null

  const plan = body?.plan === "business" ? "business" : "pro"
  const days = Math.min(365, Math.max(1, Math.floor(Number(body?.days) || 30)))
  const maxUses = Math.min(1000, Math.max(1, Math.floor(Number(body?.max_uses) || 1)))
  const note = (body?.note ?? "").trim().slice(0, 200) || null

  // Reintenta si el código aleatorio choca con uno existente.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode()
    const { data, error } = await guard.admin!
      .from("plan_codes")
      .insert({ code, plan, days, max_uses: maxUses, note, created_by: guard.userId })
      .select("code, plan, days, max_uses, used_count, expires_at, note, created_at")
      .single()

    if (!error) return NextResponse.json({ code: data })
    if (error.code !== "23505") {
      console.error("[dev/codigos] creación:", error.message)
      return NextResponse.json({ error: "No se pudo crear el código" }, { status: 500 })
    }
  }

  return NextResponse.json({ error: "No se pudo generar un código único" }, { status: 500 })
}
