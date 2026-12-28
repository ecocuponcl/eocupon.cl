# MCP remoto — preparación para el complemento de ChatGPT

Prioridad RC. Diferencia de estados exigida: MCP funcional ≠ MCP remoto
compatible ≠ complemento enviado ≠ complemento aprobado ≠ disponible.

## Estado verificado hoy (evidencia en el informe de iteración)

- Endpoint remoto: `https://www.ecocupon.cl/api/mcp/coupons` (Streamable HTTP, protocolo 2025-11-25, `serverInfo ecocupon-private 2.0.1`).
- Discovery OAuth 2.1: `/.well-known/oauth-protected-resource` apunta al authorization server de Supabase (`/auth/v1`); metadata de authorization server completa (PKCE S256, registration_endpoint DCR, refresh_token).
- PKCE + DCR: un cliente externo registró cliente dinámico con redirect_uri exacta de su listener y completó código → consentimiento → sesión (`auth.oauth_consents`/`auth.sessions` con `oauth_client_id`), con sesión persistida y renovación disponible (grant refresh_token declarado).
- Aislamiento: lecturas MCP vía RPC `mcp_oauth_read_v1/v2` que solo ven filas del consentimiento activo del usuario; `coupons` tiene política `dashboard_session_only` que bloquea tokens de sesión OAuth para CRUD directo; INSERT/UPDATE/DELETE solo con `auth.uid() = user_id`.
- Gates por plan verificados con cuenta real (plan Ecommerce: catálogo/vínculo permitidos; `create_coupon` exige Emprendedor+).
- Errores estructurados: JSON con `error` legible; 401 con `WWW-Authenticate` en el endpoint MCP.

## Alcance de la revisión

El endpoint remoto anuncia 20 herramientas. Las ocho de cuenta, cupones, recursos y catálogo se ejercitan en cinco casos positivos y tres negativos. Las doce restantes corresponden a Creative y figuran en la guía del paquete. La grabación no certifica su ejecución. El servidor stdio tiene 14 operaciones.

Ejecutar `node mcp/parity-remote.mjs` para comprobar el despacho local y `node mcp/check-review.mjs` para contrastar la guía con el listado remoto mediante el SDK. El escaneo del portal requiere verificación independiente en OpenAI.
