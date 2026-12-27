# 04 — OAuth DCR frente a JWT de sesión

## Distinción certificada

| Aspecto | JWT de sesión (login web) | Token OAuth DCR (asistente) |
| --- | --- | --- |
| Obtención | `POST /auth/v1/token?grant_type=password` | `oauth/clients/register` (DCR) + `oauth/authorize` + `oauth/token` |
| Quién lo emite | Supabase Auth, usuario directo | Supabase Auth, cliente OAuth registrado dinámicamente |
| Lecturas MCP privadas | **Rechazadas**: `mcp_oauth_read_v1` exige consent OAuth activo (`42501 Active OAuth consent required`) | Permitidas con consent vigente y scopes concedidos |
| Alcance | sesión del propio usuario | solo el comercio que otorgó el consentimiento |

## Evidencia (Supabase local + producción)

- JWT de sesión válido de dos comercios distintos (`comercio-a@test.local`,
  `comercio-b@test.local`): cada uno ve solo sus cupones; B no modifica ni crea
  con `user_id` de A (PATCH 204 sin filas; INSERT 403); B no lee el perfil de A.
- `POST /rest/v1/rpc/mcp_oauth_read_v1 {"operation":"get_account"}` con JWT de
  sesión → `42501 Active OAuth consent required` (local y producción).
- Token inválido sobre REST → 401.
- Token de sesión **sin** consent OAuth nunca activa lecturas MCP: queda
  demostrado que un asistente no puede usar credenciales de sesión web.

## Certificación DCR punta a punta — procedimiento (requiere ChatGPT real)

1. Instalar el conector en un cliente MCP compatible apuntando a
   `https://www.ecocupon.cl/api/mcp/coupons`.
2. El cliente registra cliente por DCR en
   `https://vwjdfyljacoxwabtfoco.supabase.co/auth/v1/oauth/clients/register`.
   Registrar el `client_id` resultante.
3. Autorizar con la cuenta `demo-emprendedor@ecocupon.cl`; aceptar scopes
   `openid email offline_access` en `/oauth/consent`.
4. `tools/call get_account` → debe devolver plan `pro` de esa cuenta y nadie más.
5. Repetir con `demo-ecommerce@ecocupon.cl` → plan `business`; verificar que
   `list_coupons` de una cuenta no contiene cupones de la otra.
6. Revocar el consent/token en Supabase Auth → la siguiente llamada al MCP
   responde 401 sin datos (caso negativo 3 del paquete del complemento).

Estado: los pasos 4–6 con cliente real quedan **pendientes de ejecutar con la
sesión de ChatGPT del titular**; todo el soporte de servidor (401 +
`WWW-Authenticate`, RFC 9728, scopes por consent) ya está operativo y probado
con tokens de sesión y tokens inválidos.
