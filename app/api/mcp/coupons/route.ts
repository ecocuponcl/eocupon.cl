import { privateMcpGet, privateMcpPost } from "@/lib/mcp/private-server"

export const dynamic = "force-dynamic"
export function POST(req: Request) { return privateMcpPost(req) }
export const GET = privateMcpGet
