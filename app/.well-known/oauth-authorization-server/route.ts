export const dynamic = "force-dynamic"

export function GET() {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL
  if(!url) return Response.json({error:"OAuth no configurado"},{status:503})
  return Response.redirect(url+"/auth/v1/.well-known/oauth-authorization-server",307)
}
