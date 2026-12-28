# 13 — Inventario de secretos y procedimiento de rotación

## 1) Repositorio versionado (git index + historial completo)

Escaneo por patrones (`sb_secret_`, JWT service-role/anon de Supabase,
`SUPABASE_JWT_SECRET`, `sk-proj-`, claves Flow `4E95…`/`ee62…`, contraseña
Postgres, `TestPass2026`, contraseñas demo) sobre todos los archivos tracked:

| Hallazgo | Ubicación | Clasificación | Acción |
| --- | --- | --- | --- |
| Contraseñas de cuentas demo/prueba (ahora removidas) | antes en `03-demo-accounts.md` | baja (cuentas aisladas sin datos reales) | ✅ saneadas en el commit de cierre; rotar de todos modos antes de revisión externa |
| `TestPass2026!` (usuario efímero `qa@test.local` de CI) | `.github/workflows/ci.yml` | mínima (cuenta efímera creada/destruida en Supabase local del runner; no existe en producción) | opcional: pasar a variable `secrets.E2E_QA_PASSWORD` en GitHub |
| Ninguna clave de API/service-role/JWT/OpenAI | — | — | sin acción |

`.mcp.json` versionado usa placeholders (`${FLOW_API_KEY}`); sin secretos.
`.claude/`, `.vercel/`, `.hallmark/`, `.env*` están cubiertos por
`.gitignore` (`.env*` en línea 18) y **nunca aparecen** en
`git log --all` (verificado con `--diff-filter=A`). Corrección respecto del
informe anterior: esos `.env.*` con claves son locales ignorados, no
versionados.

## 2) Archivos locales con secretos (fuera de git)

| Archivo | Contenido sensible | Rotación |
| --- | --- | --- |
| `.env.local`, `.env.local.bak`, `.env.local.backup_original` | `FLOW_API_KEY`/`FLOW_SECRET_KEY` (sandbox), `DEV_PLAN_EMAIL/CODE` | Flow sandbox: generar par nuevo en sandbox.flow.cl; DEV_PLAN_CODE: regenerar código en `/dev/plan` |
| `.env.test`, `.env.test.sandbox` | anon/service-role sandbox local + producción, FLOW sandbox, `E2E_USER_PASSWORD` | regenerar service key local (`supabase start` rota claves locales); las de producción: ver abajo |
| `.env.vercel` | service-role/JWT secret/POSTGRES password de producción, publishable keys, `sk-proj-` OpenAI, OIDC efímero | rotación en cada proveedor (abajo) |
| `.env.staging` | duplicado del anterior | ✅ ya eliminado en el freeze |

## 3) Procedimiento de rotación (no ejecutar sin autorización del titular)

Orden sugerido, un proveedor por ventana, con verificación tras cada paso:

1. **Supabase producción** (el más sensible: service-role y JWT secret):
   a) crear par nuevo de service key en Supabase Dashboard → Settings → API;
   b) actualizar `SUPABASE_SERVICE_ROLE_KEY`/secrets homólogos en Vercel
   (`vercel env …`), en el CLI local y en cualquier entorno de staging;
   c) confirmar `pnpm build` + smoke `/api/mcp` y `/api/flow/callback` en
   preview; d) revocar la clave vieja en Supabase; e) rotar
   `SUPABASE_JWT_SECRET` solo junto a Supabase Support (invalida todas las
   sesiones y tokens OAuth activos: hacerlo antes de la demo consumiría los
   consentimientos; planificarlo post-lanzamiento); f) rotar contraseña
   Postgres (Database → Settings) y propagar a los pooler URLs.
2. **Flow sandbox**: nueva cuenta/par de llaves sandbox → actualizar
   `FLOW_API_KEY`/`FLOW_SECRET_KEY` en Vercel (sandbox) y en los `.env`
   locales → borrar `.env.local.bak`/`backup_original` tras validar.
3. **OpenAI** (`sk-proj-…` solo local en `.env.vercel`): revocar y emitir
   nueva en platform.openai.com; moverla solo a Vercel secrets.
4. **Cuentas demo**: cambiar contraseña de las 4 cuentas desde Supabase Auth
   (admin users update) y entregar las nuevas por canal privado.
5. **OAuth clients DCR**: al rotar JWT secret o limpiar consentimientos,
   re-registrar el cliente en la demo de ChatGPT (procedimiento `04`).
6. **Limpieza de residuos**: eliminar `.env.local.bak`,
   `.env.local.backup_original`, `.env.vercel` tras rotar (o moverlos fuera
   del directorio del repo).

Regla de oro para todo el traspaso: valores solo por canal privado; en
tickets/informes siempre identificadores enmascarados (prefijo/sufijo).

## 4) Hallazgos de la iteración 05 (2026-12-28)

| Hallazgo | Exposición | Acción inmediata | Rotación |
| --- | --- | --- | --- |
| `scripts/gmail-oauth.mjs` imprimía `GMAIL_CLIENT_SECRET` y `GMAIL_REFRESH_TOKEN` en la terminal (iteraciones previas; scrollback y logs de sesión del agente) | media (credenciales de envío de correo) | script corregido: escribe `.env.gmail.generated` 0600 y solo muestra prefijos enmascarados | rotar client secret y revocar refresh token en Google; actualizar `GMAIL_*` en Vercel |
| Clave `OpenAI=sk-proj-…` en texto plano en `.env.vercel` (archivo local gitignored) | media | valor sustituido por marcador; grep `sk-proj-` = 0 en el repo | revocar la clave en platform.openai.com y reemplazar `OPENAI_API_KEY`/`CREATIVE_PROVIDER_KEY` en Vercel |
| `VERCEL_OIDC_TOKEN` duplicado en `.env.local*` y `.env.vercel` | baja | tratarlo como caduco | eliminar tras rotar Supabase/Postgres |
| Logs `.playwright-mcp` y diffs de evidencia | sin tokens de sesión ni claves (solo anon key pública) | — | opcional: archivar/borrar los logs antiguos |
| Nueva segregación preview/producción | — | claves `VIDEO_WORKER_KEY` y `JUMPSELLER_WEBHOOK_SECRET` distintas por entorno; valores entregados en `.env.iter05-secrets.local` (0600, gitignored) | mover a un gestor de secretos del titular y borrar el archivo local |
