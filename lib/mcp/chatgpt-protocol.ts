/**
 * Mixed, stateless MCP adapter for the ChatGPT plugin. The original public and
 * CLI transports are unchanged. This first candidate exposes only read tools.
 * No browser session or model-supplied merchant ID is trusted.
 */
type Descriptor = { name: string; [key: string]: unknown }
type Config = {
  enabled: boolean
  resource: string
  issuer: string
  clientId: string
}
type Dependencies = {
  publicTool: Descriptor
  privateTools: Descriptor[]
  verifyToken: (token: string) => Promise<string | null>
  publicPost: (request: Request) => Promise<Response>
  privatePost: (request: Request) => Promise<Response>
}

const READ_TOOLS = new Set(["get_account", "list_coupons", "get_coupon_metrics"])
const scopes = ["openid", "email"]
const versions = ["2025-11-25", "2025-06-18", "2025-03-26"]

function metadataUrl(resource: string) {
  const url = new URL(resource)
  return url.origin + "/.well-known/oauth-protected-resource" + url.pathname
}

export function pluginConfig(env: NodeJS.ProcessEnv): Config {
  const resource = (env.ECOCUPON_CHATGPT_MCP_RESOURCE ?? "").replace(/\/$/, "")
  const issuer = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "") + "/auth/v1"
  const clientId = (env.ECOCUPON_CHATGPT_MCP_CLIENT_ID ?? "").trim()
  let valid = false
  try {
    const r = new URL(resource), i = new URL(issuer)
    valid = r.protocol === "https:" && r.pathname === "/api/mcp/chatgpt" &&
      !r.search && !r.hash && !r.username && !r.password &&
      i.protocol === "https:" && !i.username && !i.password && !i.search && !i.hash
  } catch { /* incomplete configuration stays disabled */ }
  return { enabled: env.ECOCUPON_CHATGPT_MCP_ENABLED === "true" && valid, resource, issuer, clientId }
}

export function pluginResourceMetadata(config: Config) {
  return {
    resource: config.resource,
    authorization_servers: [config.issuer],
    bearer_methods_supported: ["header"],
    scopes_supported: [...scopes, "offline_access"],
    resource_documentation: new URL("/integraciones", config.resource).href,
  }
}

function parseClaims(token: string): Record<string, unknown> | null {
  try {
    if (token.length > 16384 || token.split(".").length !== 3) return null
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"))
    return claims && typeof claims === "object" && !Array.isArray(claims) ? claims : null
  } catch { return null }
}

/**
 * Supabase identity scopes are not application data permissions. Require a
 * signed resource audience and a dedicated read grant minted by the issuer,
 * only for the configured OAuth client. Never replace these with a user-selected
 * identity or the default "authenticated" audience.
 */
export function validReadClaims(claims: Record<string, unknown> | null, config: Config, now = Date.now() / 1000): boolean {
  if (!claims || !config.clientId) return false
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  return claims.iss === config.issuer && aud.includes(config.resource) &&
    claims.client_id === config.clientId && claims.ecocupon_mcp_read === true &&
    claims.role === "authenticated" && claims.is_anonymous !== true &&
    typeof claims.sub === "string" && claims.sub.length > 0 &&
    typeof claims.exp === "number" && claims.exp > now
}

export function createChatGptMcp(config: Config, deps: Dependencies) {
  const descriptors = [
    { ...deps.publicTool, title: "Buscar promociones públicas",
      securitySchemes: [{ type: "noauth" }],
      _meta: { securitySchemes: [{ type: "noauth" }] } },
    ...deps.privateTools.filter(t => READ_TOOLS.has(t.name)).map(t => ({
      ...t,
      securitySchemes: [{ type: "oauth2", scopes }],
      _meta: { securitySchemes: [{ type: "oauth2", scopes }] },
    })),
  ]
  const privateNames = new Set(descriptors.filter(t => READ_TOOLS.has(t.name)).map(t => t.name))

  return async function POST(req: Request) {
    if (!config.enabled) return new Response(null, { status: 404 })
    const origin = req.headers.get("origin")
    if (origin && ![new URL(config.resource).origin, "https://chatgpt.com", "https://chat.openai.com"].includes(origin))
      return new Response(null, { status: 403 })
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      return new Response(null, { status: 415 })
    if (Number(req.headers.get("content-length")) > 32768)
      return new Response(null, { status: 413 })
    const body = await req.text()
    if (Buffer.byteLength(body) > 32768) return new Response(null, { status: 413 })
    let msg
    try { msg = JSON.parse(body) } catch { msg = null }
    const id = msg?.id ?? null
    const options = { headers: { "Cache-Control": "no-store" } }
    const ok = (result: unknown) => Response.json({ jsonrpc: "2.0", id, result }, options)
    const err = (code: number, message: string) => Response.json({ jsonrpc: "2.0", id, error: { code, message } }, options)
    const challenge = (description: string) => ok({
      isError: true,
      content: [{ type: "text", text: description }],
      _meta: { "mcp/www_authenticate": [
        `Bearer resource_metadata="${metadataUrl(config.resource)}", error="invalid_token", error_description="${description}"`,
      ] },
    })

    if (msg?.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(-32600, "Invalid request")
    if (id === null) return new Response(null, { status: 202 })
    if (typeof id !== "string" && !Number.isSafeInteger(id)) return err(-32600, "Invalid ID")
    if (msg.method === "initialize") return ok({
      protocolVersion: versions.includes(msg.params?.protocolVersion) ? msg.params.protocolVersion : versions[0],
      serverInfo: { name: "ecocupon-chatgpt", version: "0.1.0" },
      capabilities: { tools: {} },
    })
    if (msg.method === "ping") return ok({})
    if (msg.method === "tools/list") return ok({ tools: descriptors })
    if (msg.method !== "tools/call") return err(-32601, "Method not found")
    const name = msg.params?.name
    if (name !== deps.publicTool.name && !privateNames.has(name)) return err(-32602, "Herramienta no disponible")
    const args = msg.params?.arguments ?? {}
    if (!args || typeof args !== "object" || Array.isArray(args)) return err(-32602, "Argumentos inválidos")
    // Dispatch only known names; the legacy implementation validates inputs
    // and scopes every data read to the verified user. Do not forward cookies.
    const headers = new Headers({ "Content-Type": "application/json", Accept: "application/json, text/event-stream" })
    const payload = JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } })
    if (name === deps.publicTool.name) {
      const result = await deps.publicPost(new Request(config.resource, { method: "POST", headers, body: payload }))
      return new Response(result.body, { status: result.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } })
    }
    const auth = req.headers.get("authorization")
    if (!auth?.startsWith("Bearer ")) return challenge("Conecta tu cuenta de EcoCupon.cl para continuar.")
    const token = auth.slice(7)
    const claims = parseClaims(token)
    if (!validReadClaims(claims, config)) return challenge("La autorización no es válida para este complemento.")
    // Authenticity/identity is validated by Supabase, not by decoding the JWT.
    let userId: string | null
    try { userId = await deps.verifyToken(token) } catch { userId = null }
    if (!userId || userId !== claims?.sub) return challenge("La sesión expiró o no se pudo verificar.")
    headers.set("Authorization", auth)
    const result = await deps.privatePost(new Request(config.resource, { method: "POST", headers, body: payload }))
    if (result.status === 401) return challenge("La sesión expiró o no se pudo verificar.")
    return new Response(result.body, { status: result.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } })
  }
}
