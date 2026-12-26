/**
 * Proxy de generación de fondo para Creative.
 *
 * Recibe el mismo contrato que usa renderer.ts:
 *   POST /api/creative/ai-background
 *   Headers: Authorization: Bearer <CREATIVE_PROVIDER_KEY>, Idempotency-Key: <id>
 *   Body: { prompt: string, size: "1024x1024" }
 *
 * Retorna PNG binario.
 *
 * Soporta b64_json y url temporal. Las credenciales internas (CREATIVE_PROVIDER_KEY)
 * son independientes de OPENAI_API_KEY; nunca deben coincidir.
 */

import { timingSafeEqual } from "node:crypto"
import { assertPublicHttpsUrl } from "../../../../lib/security/url.mjs"

export const dynamic = "force-dynamic"
export const maxDuration = 60

function matchesSecret(actual: string, expected: string): boolean {
  const a = Buffer.from(actual)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(req: Request) {
  const allowedKey = process.env.CREATIVE_PROVIDER_KEY
  const openaiKey = process.env.OPENAI_API_KEY

  if (!allowedKey || !openaiKey) {
    return Response.json({ error: "Servicio de fondo IA no configurado" }, { status: 503 })
  }
  if (matchesSecret(allowedKey, openaiKey)) {
    console.error("[ai-background] CREATIVE_PROVIDER_KEY no puede ser igual a OPENAI_API_KEY")
    return Response.json({ error: "Configuración de credenciales inválida" }, { status: 503 })
  }

  const auth = req.headers.get("authorization") ?? ""
  if (!auth.startsWith("Bearer ")) {
    return new Response(null, { status: 401 })
  }
  const token = auth.slice(7)
  if (!matchesSecret(token, allowedKey)) {
    return new Response(null, { status: 403 })
  }

  let body: { prompt?: string; size?: string }
  try {
    body = await req.json()
  } catch {
    return new Response(null, { status: 400 })
  }

  const prompt = (
    typeof body.prompt === "string" && body.prompt.trim()
      ? body.prompt
      : "Abstract emerald studio backdrop, subtle light rays, no objects, no text"
  ).slice(0, 1000)
  const size = "1024x1024"

  const openaiRes = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${openaiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-image-2",
      prompt,
      n: 1,
      size,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(55000),
  })

  if (!openaiRes.ok) {
    console.error("[ai-background] OpenAI error:", openaiRes.status)
    return Response.json({ error: "No se pudo generar el fondo" }, { status: 502 })
  }

  const json = (await openaiRes.json()) as {
    data?: Array<{ b64_json?: string; url?: string }>
  }

  const b64 = json.data?.[0]?.b64_json
  if (b64) {
    const pngBytes = Buffer.from(b64, "base64")
    return new Response(pngBytes, {
      status: 200,
      headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
    })
  }

  const imgUrl = json.data?.[0]?.url
  if (!imgUrl) {
    return Response.json({ error: "No se pudo generar el fondo" }, { status: 502 })
  }

  let safeUrl: URL
  try {
    safeUrl = await assertPublicHttpsUrl(imgUrl)
  } catch {
    return Response.json({ error: "Origen de imagen externo rechazado" }, { status: 502 })
  }

  const imgRes = await fetch(safeUrl, {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  })
  if (!imgRes.ok) {
    return Response.json({ error: "No se pudo descargar el fondo generado" }, { status: 502 })
  }
  const pngBytes = Buffer.from(await imgRes.arrayBuffer())
  return new Response(pngBytes, {
    status: 200,
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
  })
}
