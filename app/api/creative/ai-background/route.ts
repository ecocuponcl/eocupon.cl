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
 * Adapta la API de OpenAI Images (que retorna JSON con b64_json) al
 * contrato binario que espera renderer.ts.
 *
 * Para usar: CREATIVE_PROVIDER_URL=https://www.ecocupon.cl/api/creative/ai-background
 *            CREATIVE_PROVIDER_KEY=<la misma OPENAI_API_KEY>
 */

export const dynamic = "force-dynamic"
export const maxDuration = 60

const ALLOWED_KEY = process.env.CREATIVE_PROVIDER_KEY

export async function POST(req: Request) {
  // Autenticación: misma clave que el renderer pasa en Authorization
  const auth = req.headers.get("authorization")
  if (!auth?.startsWith("Bearer ") || !ALLOWED_KEY) {
    return new Response(null, { status: 401 })
  }
  if (auth.slice(7) !== ALLOWED_KEY) {
    return new Response(null, { status: 403 })
  }

  const openaiKey = process.env.OPENAI_API_KEY
  if (!openaiKey) {
    return Response.json({ error: "OPENAI_API_KEY no configurada" }, { status: 503 })
  }

  let body: { prompt?: string; size?: string }
  try {
    body = await req.json()
  } catch {
    return new Response(null, { status: 400 })
  }

  const prompt = (body.prompt ?? "Abstract emerald studio backdrop, subtle light rays, no objects, text or logos").slice(0, 1000)
  const size = body.size === "1024x1024" ? "1024x1024" : "1024x1024"

  // Llama a OpenAI Images con response_format b64_json
  const openaiRes = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${openaiKey}`,
    },
    body: JSON.stringify({
      model: "dall-e-3",
      prompt,
      n: 1,
      size,
    }),
    signal: AbortSignal.timeout(55000),
  })

  if (!openaiRes.ok) {
    const err = await openaiRes.text()
    console.error("[ai-background] OpenAI error:", openaiRes.status, err.slice(0, 300))
    return Response.json({ error: "proveedor", detail: err.slice(0, 200) }, { status: 502 })
  }

  const json = await openaiRes.json() as {
    data?: Array<{ b64_json?: string; url?: string }>
  }

  // Soporta b64_json (dall-e-3 legacy) y url (dall-e-3 / gpt-image-1)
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
    return Response.json({ error: "sin imagen en respuesta", raw: JSON.stringify(json).slice(0,200) }, { status: 502 })
  }

  // Descargar desde la URL temporal de OpenAI y retornar como PNG
  const imgRes = await fetch(imgUrl, { signal: AbortSignal.timeout(30000) })
  if (!imgRes.ok) {
    return Response.json({ error: "descarga de imagen falló", status: imgRes.status }, { status: 502 })
  }
  const pngBytes = Buffer.from(await imgRes.arrayBuffer())
  return new Response(pngBytes, {
    status: 200,
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
  })
}