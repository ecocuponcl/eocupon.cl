import { createClient } from "@supabase/supabase-js"
import { createChatGptMcp, pluginConfig } from "@/lib/mcp/chatgpt-protocol"
import { privateMcpPost, privateTools } from "@/lib/mcp/private-server"
import { publicMcpPost, publicTool } from "@/lib/mcp/public-server"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  const config = pluginConfig(process.env)
  return createChatGptMcp(config, {
    publicTool,
    privateTools,
    publicPost: publicMcpPost,
    privatePost: request => privateMcpPost(request, { chatgptReadOnly: true }),
    verifyToken: async token => {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      if (!url || !key) return null
      const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
      const { data, error } = await supabase.auth.getUser(token)
      return error ? null : data.user?.id ?? null
    },
  })(req)
}

export function GET() {
  if (!pluginConfig(process.env).enabled) return new Response(null, { status: 404 })
  return new Response(null, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } })
}
