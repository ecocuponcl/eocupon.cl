# EcoCupon.cl — complemento instalable de ChatGPT (candidato)

Objetivo: un único complemento de directorio para consumidores y comercios, con un servidor HTTPS mixto (catálogo sin login; cuenta/comercio con OAuth). La CLI conserva `/api/mcp` y `/api/mcp/coupons`. No se duplican consultas de negocio: el adaptador llama los mismos handlers. No se publica ni activa este candidato todavía.

## P0: contrato y código

- `POST /api/mcp/chatgpt` anuncia `securitySchemes` y su espejo `_meta`, y emite errores de herramienta con `mcp/www_authenticate`. La metadata del recurso está en `/.well-known/oauth-protected-resource/api/mcp/chatgpt`; el recurso es la URL configurada del adaptador.
- Catálogo público y tres herramientas privadas de lectura. Las tres herramientas de escritura existentes siguen en CLI, no en este candidato. No se prometen gestión de agencia, Instagram, publicación o checkout.
- Estado predeterminado: deshabilitado. Sin flag, issuer y URL canónica completos, responde 404; sin client_id permite escaneo público, pero rechaza toda operación privada. Requiere `ECOCUPON_CHATGPT_MCP_ENABLED=true`, `ECOCUPON_CHATGPT_MCP_RESOURCE` (URL HTTPS exacta de ese entorno, terminada en /api/mcp/chatgpt), `ECOCUPON_CHATGPT_MCP_CLIENT_ID` (ID de cliente OAuth registrado por el portal) y las variables Supabase **del entorno aislado**. La ruta CLI privada conserva su flag `ECOCUPON_MCP_ENABLED`.
- Supabase debe validar el token; el adaptador además exige el mismo issuer, audience exacta, client_id autorizado, expiración y claim de lectura firmado `ecocupon_mcp_read=true` emitido por el servidor de autorización. No acepta tokens de sesión normales ni el audience genérico por sí solo. Ningún valor enviado por el modelo concede permisos. El token del candidato se rechaza en la entrada CLI; el modo interno permite solo las tres lecturas.
- El OAuth de Supabase emite por defecto `aud=authenticated`; `openid/email` son scopes de identidad, **no permisos de datos de comercio**. No fingir scopes custom. Antes de habilitar en un proyecto aislado, diseñar/probar un access-token hook que vincule el recurso y el cliente de ChatGPT y emita el permiso de lectura, incluyendo renovación/revocación. Verificar que las políticas RLS y RPC también impidan acceso directo a otras tablas o escrituras con ese client_id, incluso por Data API, y que no se afectan otras sesiones/CLI. No aplicar este hook ni policies en ecobase sin revisión y pruebas.
- Portal puede registrar cliente DCR; confirmar el ID resultante y el callback exacto en el entorno aislado antes de aprobar cualquier consentimiento. No aceptar una URI comodín ni usar secretos en URLs/ZIP.

## P1: criterios de aceptación antes de publicar

1. `node --test tests/chatgpt-mcp.test.mjs`, typecheck, lint y build; probar las rutas HTTP del servidor local. Fixtures prueban el despacho y separación simulada, no RLS real.
2. Proyecto Supabase aislado, dos comercios ficticios con perfiles y cupones distintos; revisión de hook, audiencia, client_id, grants y RLS, incluido acceso directo con el token. No usar Preview conectado a la base productiva.
3. Desde el portal de desarrollador de OpenAI, crear un borrador con el servidor de prueba y escanear herramientas. Verificar conexión OAuth, callback exacto, renovación, revocación y cuenta esperada. Probar get_account, list_coupons, métricas propias y denegación de cupón ajeno, token inválido y tools de escritura. Reprobar también ambos MCP actuales con CLI.
4. Grabar una demostración auténtica y silenciosa del flujo real, preparar cuenta de revisión aislada, confirmar privacidad/términos, titularidad y soporte. No declarar las pruebas de integración como completadas hasta que se ejecuten.

## P2/P3: paquete y directorio

El paquete vive en `plugins/ecocupon-chatgpt/` con `.codex-plugin/plugin.json`, `.mcp.json` e icono real del proyecto (formato de compatibilidad Codex aceptado por el portal de plugins). Se eligió este formato porque el esquema portable MCP publicado en agent-plugins.org rechaza actualmente la extensión de autenticación OpenAI que exige el portal; no se elimina esa extensión. La validación definitiva corresponde al escaneo oficial, aún no ejecutado. Declara un servidor mixto y DCR; contiene cinco casos positivos y tres negativos de revisión. Los casos son expectativas, no resultados. El ZIP apunta a la URL canónica **candidata** y al AS productivo futuro; no conectar ni someter el ZIP mientras la ruta está deshabilitada. Para revisión del entorno aislado reemplazar los endpoints por los verificados de ese entorno, no por producción.
```sh
cd plugins/ecocupon-chatgpt
zip -r /tmp/EcoCupon.cl-chatgpt-candidato.zip .codex-plugin .mcp.json assets
```
Subir al portal de plugins de OpenAI requiere organización/desarrollador verificado, dominio, escaneo, autorización, materiales de revisión y aprobación de OpenAI. El ZIP no es una instalación, y un MCP personalizado no equivale a distribución pública. Antes de enviar/publicar verificar titularidad e identidad del desarrollador y mostrar el borrador a Pedro. No instalar un plan extra solamente para resolver la prueba. La capacidad del directorio puede variar por plan y plataforma.

Referencias oficiales:
- https://developers.openai.com/plugins/build/auth
- https://developers.openai.com/plugins/deploy/submission
- https://developers.openai.com/plugins/build/plugins
- https://supabase.com/docs/guides/auth/oauth-server/token-security
- https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
