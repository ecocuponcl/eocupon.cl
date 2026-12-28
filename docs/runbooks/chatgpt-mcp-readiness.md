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

## Matriz de paridad de operaciones (hallazgo a corregir)

| Operación | Remoto (8) | stdio (14) |
| --- | --- | --- |
| get_account / get_coupon / get_coupon_metrics / get_creative_assets / list_catalog / link_jumpseller_product | sí | — (equivalentes: get_metrics, composición de piezas vía Creative) |
| list_coupons / create_coupon | sí | sí |
| get_balance / upload_photo / create_photo_reference / register_import / import_photo / generate_creative / get_creative / preview_creative / save_creative / share_creative / revoke_creative | **no** | sí |

Acción recomendada antes de declarar compatibilidad con ChatGPT: exponer en el
endpoint remoto el subconjunto de Creative (al menos `get_balance`,
`create_photo_reference`, `register_import`, `import_photo`,
`generate_creative` modo compose, `get_creative`, `preview_creative`,
`save_creative`, `share_creative`, `revoke_creative`) con los mismos guards de
plan/idempotencia del stdio. Sin esto, el complemento puede crear la campaña pero
no producir ni distribuir piezas: no se anuncia esa capacidad.

## Requisitos de publicación para el conector (intervención del titular)

1. Registro de la app/conector en el portal de desarrolladores de OpenAI con URL MCP y esquemas; el flujo quedó preparado y en revisión de plataforma (`pending_approval: Conector ChatGPT`).
2. Validar el transporte que exige el cliente objetivo (Streamable HTTP con OAuth; sin dependencia de stdio local ni de Kiro).
3. Confirmación de acciones sensibles: `create_coupon`, `generate_creative` (consume saldo) y `share_creative` deben seguir exigiendo confirmación del usuario en el cliente.
4. Rotación/limpieza de clientes dinámicos caducos en `auth.oauth_clients` (higiénico, no bloqueante).

## Prueba de aceptación pendiente (requiere consentimiento humano)

Ventana limpia de navegador → login con cuenta QA (`demo-emprendedor@ecocupon.cl`) → aprobar consentimiento → `get_account` debe devolver la identidad QA; luego revocar desde `/dashboard/cuenta` → la siguiente llamada MCP debe responder 401 y pedir reautorización. Además verificar que la sesión QA no ve cupones de 4Time (RLS ya probado por políticas; validar por flujo).
