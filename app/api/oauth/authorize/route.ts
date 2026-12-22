// Los formularios anteriores vuelven a la pantalla de autorización verificada.
import { SITE_URL } from "@/lib/site-url"
export async function POST(req: Request) {
  const id = (await req.formData().catch(() => null))?.get("authorization_id")
  if (typeof id !== "string" || !id) return new Response(null, { status: 400 })
  return Response.redirect(SITE_URL + "/oauth/consent?authorization_id=" + encodeURIComponent(id), 303)
}
