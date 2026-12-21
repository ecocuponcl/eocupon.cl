/**
 * OAuth 2.0 Protected Resource Metadata — RFC 9728
 *
 * Los clientes MCP (Claude, Kiro, Codex…) leen este endpoint para descubrir
 * qué Authorization Server emite tokens válidos para este recurso.
 *
 * Flujo de discovery del cliente MCP (spec 2025-06-18):
 *   1. El cliente intenta una llamada al MCP.
 *   2. Recibe HTTP 401 con:
 *      WWW-Authenticate: Bearer resource_metadata="<esta_url>"
 *   3. Fetcha este endpoint y lee `authorization_servers`.
 *   4. Va a los endpoints OIDC de Supabase para iniciar el flujo OAuth.
 *
 * NOTA OPERATIVA: Supabase OAuth Server debe estar habilitado en
 *   Dashboard → Authentication → OAuth Server
 * antes de que el flujo completo funcione. Este endpoint se puede servir
 * ahora; el cliente encontrará el AS pero no podrá completar el login hasta
 * que el AS esté activo.
 *
 * El issuer real de Supabase Auth es https://<ref>.supabase.co/auth/v1
 * (confirmado en /.well-known/openid-configuration).
 */

import { SITE_URL } from "@/lib/site-url"

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!

export const dynamic = "force-dynamic"

export function GET() {
  const resource = `${SITE_URL}/api/mcp/coupons`
  const authServer = `${SUPABASE_URL}/auth/v1`

  const metadata = {
    // La URL canónica de este recurso protegido.
    resource,

    // El Authorization Server que emite tokens válidos para este recurso.
    // Supabase publica OIDC discovery en: {authServer}/.well-known/openid-configuration
    authorization_servers: [authServer],

    // Métodos de autenticación de bearer token aceptados.
    bearer_methods_supported: ["header"],

    // Scopes que el recurso acepta (los emite Supabase Auth).
    // openid: identidad del usuario (sub, email).
    // offline_access: permite emitir refresh_token.
    scopes_supported: ["openid", "email", "offline_access"],

    // La documentación de las herramientas disponibles.
    resource_documentation: `${SITE_URL}/integraciones`,

    // La pantalla de consentimiento de Ecocupon (configurada en Supabase).
    // Supabase redirige aquí durante el flujo de autorización OAuth.
    authorization_ui: `${SITE_URL}/oauth/consent`,
  }

  return Response.json(metadata, {
    headers: {
      "Cache-Control": "public, max-age=3600",
      "Access-Control-Allow-Origin": "*",
    },
  })
}

// Preflight CORS para clientes que lo necesiten.
export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  })
}
