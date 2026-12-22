import "server-only"
import { createAdminClient } from "./supabase/admin"
import type { Capability } from "./agent-permissions"
import { SITE_URL } from "./site-url"

// Evaluar únicamente después de auth.getUser(token), con el mismo token.
export function verifiedClient(token: string, owner: string, issuer: string, now = Date.now()) {
  let claims
  try {
    claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString())
  } catch {
    return null
  }
  const audiences = Array.isArray(claims?.aud) ? claims.aud : [claims?.aud]
  const resource = process.env.MCP_TOKEN_AUDIENCE || SITE_URL + "/api/mcp/coupons"
  if (
    claims?.iss !== issuer ||
    claims.sub !== owner ||
    !/^https?:\/\//.test(resource) ||
    !audiences.includes(resource) ||
    !Number.isSafeInteger(claims.exp) ||
    claims.exp * 1000 <= now ||
    typeof claims.client_id !== "string" ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(claims.client_id)
  )
    return null
  return claims.client_id as string
}

export async function recordAuthorizedAction(
  token: string,
  owner: string,
  capability: Capability,
  action: string,
) {
  const client = verifiedClient(token, owner, process.env.NEXT_PUBLIC_SUPABASE_URL + "/auth/v1")
  const db = createAdminClient()
  if (!client || !db) return false
  const { data, error } = await db.rpc("authorize_agent_action", {
    p_owner: owner,
    p_client: client,
    p_capability: capability,
    p_action: action,
  })
  if (error) console.error("[mcp] authorization", error.code)
  return !error && data === true
}
