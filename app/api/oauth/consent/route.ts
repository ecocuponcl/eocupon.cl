import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { capabilities } from "@/lib/agent-permissions"
import { SITE_URL } from "@/lib/site-url"

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(SITE_URL).origin) return new Response(null, { status: 403 })
  const session = await createClient()
  const {
    data: { user },
  } = await session.auth.getUser()
  const db = createAdminClient()
  if (!user || !db) return new Response(null, { status: user ? 503 : 401 })
  const body = await request.json().catch(() => null)
  if (body?.action === "revoke" && typeof body.clientId === "string") {
    const { error } = await db
      .from("agent_grants")
      .update({ revoked_at: new Date().toISOString() })
      .eq("owner_id", user.id)
      .eq("client_id", body.clientId)
      .select("client_id")
      .single()
    return new Response(null, { status: error ? 400 : 204 })
  }
  if (
    !body?.id ||
    !Array.isArray(body.permissions) ||
    !body.permissions.every((p: unknown) => typeof p === "string" && Object.hasOwn(capabilities, p))
  )
    return new Response(null, { status: 400 })
  const { data: details, error } = await session.auth.oauth.getAuthorizationDetails(body.id)
  if (
    error ||
    !details ||
    !("client" in details) ||
    details.user.id !== user.id ||
    details.authorization_id !== body.id
  )
    return new Response(null, { status: 403 })
  const result = await session.auth.oauth.approveAuthorization(body.id, { skipBrowserRedirect: true })
  if (result.error || !result.data?.redirect_url) return new Response(null, { status: 502 })
  const grant = await db
    .from("agent_grants")
    .upsert({
      owner_id: user.id,
      client_id: details.client.id,
      capabilities: body.permissions,
      approved_at: new Date().toISOString(),
      revoked_at: null,
    })
  if (grant.error) return new Response(null, { status: 503 })
  return Response.json({ redirect: result.data.redirect_url }, { headers: { "Cache-Control": "no-store" } })
}
