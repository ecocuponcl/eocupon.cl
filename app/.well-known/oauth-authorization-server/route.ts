/**
 * OAuth 2.0 Authorization Server Metadata — RFC 8414
 *
 * Algunos clientes MCP hacen discovery desde la URL del recurso en lugar
 * de desde la URL del AS. Este endpoint redirige al discovery real de
 * Supabase Auth para que esos clientes encuentren los endpoints correctos.
 *
 * Ruta: GET /.well-known/oauth-authorization-server
 *
 * Cuando Supabase OAuth Server esté habilitado, el endpoint de Supabase
 * devolverá authorization_endpoint, token_endpoint, etc.
 * Mientras tanto devolvemos el OIDC discovery de Supabase, que ya tiene
 * los mismos datos.
 */

const SUPABASE_URL = (
  process.env.NEXT_PUBLIC_SUPABASE_URL ??
  "https://vwjdfyljacoxwabtfoco.supabase.co"
)

export const dynamic = "force-dynamic"

export function GET() {
  // Redirigir al discovery oficial de Supabase.
  // Cuando Supabase OAuth Server esté activo, esto también estará disponible:
  // ${SUPABASE_URL}/auth/v1/.well-known/oauth-authorization-server
  return Response.redirect(
    `${SUPABASE_URL}/auth/v1/.well-known/openid-configuration`,
    307,
  )
}
