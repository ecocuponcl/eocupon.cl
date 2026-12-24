import { pluginConfig, pluginResourceMetadata } from "@/lib/mcp/chatgpt-protocol"

export const dynamic = "force-dynamic"

export function GET() {
  const config = pluginConfig(process.env)
  if (!config.enabled) return new Response(null, { status: 404 })
  return Response.json(pluginResourceMetadata(config), {
    headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" },
  })
}
