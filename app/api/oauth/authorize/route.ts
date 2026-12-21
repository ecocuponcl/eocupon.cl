/**
 * POST /api/oauth/authorize
 *
 * Recibe la confirmación de consentimiento de la pantalla /oauth/authorize
 * y delega en Supabase Auth para completar el flujo OAuth 2.1.
 *
 * Supabase Auth maneja:
 *   - Validar que authorization_id corresponde a la sesión del usuario
 *   - Emitir el authorization code con PKCE
 *   - Redirigir al cliente con el code
 *
 * Este endpoint es un puente entre el formulario HTML y la API de Supabase.
 * El endpoint de aprobación de Supabase es:
 *   POST {SUPABASE_URL}/auth/v1/oauth/consent/{authorization_id}/approve
 *
 * NOTA: Requiere que OAuth Server esté habilitado en Supabase.
 * Mientras esté deshabilitado, el endpoint responde 503 con instrucciones.
 */

import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { SITE_URL } from "@/lib/site-url"

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!

export async function POST(req: NextRequest) {
  // Verificar sesión activa del usuario.
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: "Sesión requerida" }, { status: 401 })
  }

  let body: FormData
  try {
    body = await req.formData()
  } catch {
    return NextResponse.json({ error: "Body inválido" }, { status: 400 })
  }

  const authorizationId = body.get("authorization_id")?.toString() ?? ""
  const redirectUri     = body.get("redirect_uri")?.toString() ?? ""
  const state           = body.get("state")?.toString() ?? ""

  if (!authorizationId) {
    // OAuth Server no está habilitado o el flujo no pasó por Supabase.
    // Redirigir al redirect_uri con error descriptivo.
    const errorUrl = redirectUri
      ? `${redirectUri}${redirectUri.includes("?") ? "&" : "?"}error=server_error&error_description=${encodeURIComponent("OAuth Server no está habilitado en este proyecto. Habilítalo en Dashboard → Authentication → OAuth Server.")}&state=${encodeURIComponent(state)}`
      : `${SITE_URL}/oauth/authorize?error=server_error`
    return NextResponse.redirect(errorUrl, 302)
  }

  // Delegar la aprobación a Supabase Auth.
  // Supabase redirigirá al cliente con el authorization code.
  const approveUrl = `${SUPABASE_URL}/auth/v1/oauth/consent/${encodeURIComponent(authorizationId)}/approve`

  // Reenviar la sesión del usuario (cookies) para que Supabase pueda
  // verificar que quien aprueba es el mismo usuario que inició el flujo.
  const cookieHeader = req.headers.get("cookie") ?? ""

  const supabaseResponse = await fetch(approveUrl, {
    method: "POST",
    headers: {
      "Cookie": cookieHeader,
      "Content-Type": "application/json",
      "apikey": process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    },
    redirect: "manual",
    cache: "no-store",
  })

  // Supabase responde con 302 → redirect_uri?code=...
  if (supabaseResponse.status === 302 || supabaseResponse.status === 301) {
    const location = supabaseResponse.headers.get("location")
    if (location) return NextResponse.redirect(location, 302)
  }

  // Error de Supabase: mostrar mensaje.
  const errorBody = await supabaseResponse.json().catch(() => ({}))
  console.error("[oauth/authorize] Supabase error:", supabaseResponse.status, errorBody)

  const errorUrl = redirectUri
    ? `${redirectUri}${redirectUri.includes("?") ? "&" : "?"}error=server_error&state=${encodeURIComponent(state)}`
    : `${SITE_URL}/oauth/authorize?error=server_error`
  return NextResponse.redirect(errorUrl, 302)
}
