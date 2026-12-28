# Iteración 05 — correcciones de seguridad, cierre de Vercel/MCP/video y validación móvil

Rama: `iter05/consolidacion-producto-comercial` (creada desde
`iter04/cierre-complemento-creative`). Preview validado de punta a punta:
`https://ecocupon-gtxg4d8qu-ecocupon.vercel.app` (video) y consolidado final
`https://ecocupon-b1h9abjnv-ecocupon.vercel.app` (batería completa re-ejecutada
tras integrar el cherry-pick del PR #19). PR de consolidación: **#22** (abierto);
PRs #19 y #20 cerrados como superseded. Producción NO promovida.
Cuenta de pruebas: QA (`flowtest@gmail.com`, plan pro efectivo), nunca un
cliente de pago; cupones creados son borradores privados `QA5MCP-*`.

## Commits de la iteración

- fix(sec): secretos fuera de la terminal (gmail-oauth escribe archivo 0600),
  saneo de la clave OpenAI expuesta en `.env.vercel`, guardas anti-producción
  en pruebas y worker.
- fix(env): SITE_URL por entorno (preview usa VERCEL_BRANCH_URL/VERCEL_URL);
  el MCP remoto deja de anunciar `www.ecocupon.cl` desde un preview.
- fix(mcp): puente Creative del endpoint remoto convierte las Response de
  error del servicio (antes: HTTP 500 vacío).
- fix(creative): regex de UUID malformada (faltaba el guion del último grupo)
  rompía TODAS las validaciones de Creative en runtime — incluido el historial
  del panel (`GET /api/creative/history/<cupón>` devolvía 400). Corregida y
  etiquetada (`x-eco-fail`) para trazabilidad.
- fix(creative): gate de tamaño de foto por cuerpo real (Content-Length no
  está garantizado en puentes/proxies).
- fix(video): subida del MP4 mediante endpoint autenticado con
  VIDEO_WORKER_KEY (`POST /api/creative/video/:id/upload`) y storage con
  service role en servidor; la subida firmada anónima era rechazada por RLS y
  enviar la service key al VPS expondría credenciales.
- feat(video): Dockerfile Node 22 + FFmpeg del worker, guard de producción y
  runbook Dokploy.
- feat(tests): recorrido funcional MCP remoto, webhook Jumpseller y recorrido
  móvil Playwright con evidencias.

## Tabla obligatoria

| Funcionalidad | Estado inicial | Corrección realizada | Prueba ejecutada | Resultado real | Evidencia verificable | Costo operativo | Bloqueos pendientes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Secretos en terminal | `scripts/gmail-oauth.mjs` imprimía GMAIL_CLIENT_SECRET y GMAIL_REFRESH_TOKEN | Escribe `.env.gmail.generated` 0600 (gitignored) y solo imprime prefijos enmascarados | `node --check`; grep de patrones de secretos en scripts | Sin impresión de secretos; valores solo en archivo restringido | Diff del script; este informe | 0 | Rotar credenciales Gmail ya impresas (abajo) |
| Secretos en logs locales | Desconocido | Escaneo de `.playwright-mcp/*.log`, page snapshots y diffs de evidencia | grep de `Bearer …`, `GMAIL_*`, `sk-`, `service_role` | Sin tokens de sesión ni claves en logs; solo la clave anon pública (publicable) en un helper de OAuth | Salida del escaneo en la sesión | 0 | Borrar logs viejos de `.playwright-mcp` al archivar la iteración |
| Clave OpenAI expuesta localmente | `OpenAI=sk-proj-…` en `.env.vercel` (archivo local no versionado) | Valor sustituido por marcador; el archivo sigue gitignored | grep `sk-proj-` → 0 ocurrencias | Clave fuera del archivo local | `.env.vercel` saneado | 0 | Revocar/rotar la clave en platform.openai.com y actualizar `OPENAI_API_KEY` en Vercel |
| Separación preview/producción | `NEXT_PUBLIC_SITE_URL` de Preview apuntaba a `www.ecocupon.cl`; flags MCP/Creative/Video solo en producción | Preview sin esa variable: `lib/site-url.ts` resuelve `VERCEL_BRANCH_URL/VERCEL_URL`; flags y claves propias de preview en Vercel; `VIDEO_WORKER_KEY` y `JUMPSELLER_WEBHOOK_SECRET` distintos por entorno; secretos de iteración en `.env.iter05-secrets.local` (0600, gitignored) | `vercel env ls`; probes HTTP del preview | resource_metadata y enlaces del preview usan el dominio del preview; MCP/Creative/Video activos SOLO para pruebas en preview; producción intacta | `vercel env ls` (Preview vs Production); cabecera WWW-Authenticate del preview | 0 | — |
| Pruebas sin consumo productivo | Scripts aceptaban BASE_URL de producción | Guardas: `test-mcp-oauth`, recorrido funcional MCP y worker rechazan `www.ecocupon.cl` salvo opt-in explícito (`ECOCUPON_ALLOW_PROD_TESTS`/`ECOCUPON_WORKER_ALLOW_PROD`) | Ejecución del worker con ECOCUPON_URL de producción | Worker aborta con rc=2 y mensaje explícito | Salida `Rechazado: ECOCUPON_URL apunta a producción…` | 0 | — |
| Vercel preview funcional | Preview sin MCP/Creative/Video; respuesta solo 401/404 | Variables de preview corregidas + build limpio (`pnpm build` OK) y redeploy | Suite OAuth/público (`scripts/test-mcp-oauth.mjs`) contra preview | 64/64 PASS: 401+WWW-Authenticate, issuer/expiración inválidos, initialize/ping/tools/list, MCP público completo | Preview `ecocupon-gtxg4d8qu`; salida de la suite | 0 | — |
| MCP remoto — catálogo | tools/list exponía 20 herramientas, el verificador exigía 21 | El 21 era un duplicado de `get_coupon_metrics` dentro del verificador; `mcp/parity-remote.mjs` deduplica y exige exactamente 20 únicas, cuenta el array `tools` y prohíbe duplicados y herramientas de video | `node mcp/parity-remote.mjs`; HTTP tools/list del preview | PASS: stdio 14 + remotas exigidas 20; tools/list HTTP = 20 únicas, sin video | Salida del parity + JSON del tools/list | 0 | — |
| MCP remoto — operaciones autorizadas | Solo lecturas demostradas; Creative remoto fallaba (500 vacío) | Puente de errores del servicio + fixes UUID/tamaño; recorrido funcional real con sesión QA | `scripts/test-mcp-remote-functional.mjs` contra preview | 49/49 PASS: get_account (plan QA pro, `generation_via_mcp=true`, `video_via_mcp=false`), create_coupon privado, upload_photo, referencia firmada, generate compose, 3 piezas, preview PNG por MCP, saldo baja exactamente 1, save, share honesto en borrador, revoke, historial, get_coupon/get_creative_assets con estado del descuento | Log de la suite en la sesión; preview funcional | 0 (composición local, sin IA) | OAuth QA remoto con consentimiento humano queda como aceptación final del titular |
| Historial Creative del panel | `GET /api/creative/history/<cupón>` devolvía 400 por la regex UUID malformada | Regex corregida; sitios de fallo etiquetados (`x-eco-fail`) | curl con sesión QA + suite MCP | 200 con generaciones/piezas/links; upload-urls 201 | Salidas curl del preview | 0 | — |
| Worker de video — VPS Dokploy | VPS existente sin evaluar | Sondeo de disponibilidad | SSH (`89.116.23.167:22`) timeout; TCP 22/80/443/2222/2200/3000 cerrados | **VPS caído/inaccesible**: no se pudieron medir CPU/RAM/disco ni desplegar el servicio | Salidas ssh/nc de la sesión | 0 | Levantar el VPS (titular); luego crear el servicio Dokploy con el Dockerfile ya validado |
| Worker de video — imagen y config | Dockerfile/dependencias inexistentes | `scripts/worker/Dockerfile` (Node 22 slim + FFmpeg + DejaVu) y `package.json` del worker | `docker build` local | Imagen construida y ejecutada | Imagen local `ecocupon-video-worker` | 0 | Publicar la imagen en el registro del VPS al levantarlo |
| Worker de video — generación real | Solo pipeline sintético local | Worker consume la cola del preview con clave de preview | Docker run aislado (heartbeat → job QA → WORKER_ONCE=1) | `PASS 6f392bc4…/<owner>/video.mp4`; job `done` | Salida del worker; consulta de estado por API | 0 (CPU de prueba) | Worker de producción: decidir arranque con `ECOCUPON_WORKER_ALLOW_PROD=1` |
| Video — almacenamiento y reproducción | Subida firmada anónima rechazada (RLS 403/400) | Endpoint `/upload` autenticado con VIDEO_WORKER_KEY; storage con service role en servidor | Descarga firmada (`/stream`) y navegación móvil | `Content-Type: video/mp4`; MP4 H.264 1080x1920 12 s, 66.983 B | `docs/reports/iteration-05-assets/iteration-05-mobile-video.mp4` + captura de reproducción móvil | 0 | — |
| Webhook Jumpseller | Secret ausente → 503 | Secretes propios para preview y producción (valores distintos, archivo local 0600); suite funcional | `scripts/test-webhook-jumpseller.mjs` contra preview | 7/7 PASS: firma inválida/ausente 401, JSON/código 400, firma válida 200 `matched:false`, reenvío idempotente | Salida de la suite; `vercel env ls` | 0 | Registrar el webhook en el panel de la tienda con el secret de producción (titular) y validar con un pedido real; rama `matched:true` queda cubierta por PK `order_id` + revisión |
| Recorrido móvil completo | Pendiente de iteraciones previas | Script Playwright real (iPhone 390x844) contra preview con QA | `scripts/e2e/mobile-iter05.mjs` fases enqueue/verify | Login → dashboard; alta de job por API del panel con cookies; estado done; 3 piezas PNG (1080/1350/1920); reproducción MP4 | `docs/reports/iteration-05-assets/iteration-05-mobile-*.png|.mp4` | 0 | — |
| Consolidación PRs | PR #19 y #20 abiertos sobre ramas paralelas | #20 ya consolidado por `a48edd2` (mismo contenido que `f70ccb5`); #19 cherry-pick `968f061` sobre la rama iter05 | `pnpm lint`/`pnpm/build`/suites tras el cherry-pick + batería completa contra el preview consolidado | Onboarding 3/3; OAuth/público 64/64; webhook 7/7; funcional remoto 49/49; sin regresiones. PR nuevo **#22** abierto; #19/#20 cerrados como superseded | PR #22 y comentarios de cierre | 0 | Merge a producción: decisión del titular |
| Promoción a producción | No autorizada | — | — | No promovida; preview es el único entorno con los flags de prueba | `vercel ls` (solo previews nuevos) | 0 | Autorización explícita del titular |

## Regresiones ejecutadas tras los fixes

`pnpm lint` (0 errores, 6 avisos preexistentes) · `pnpm build` OK ·
`node mcp/server.mjs --check` 14/14 · `node --test mcp/server.test.mjs` 2/2 ·
`node mcp/parity-remote.mjs` PASS · `tests/creative|creative-qr|plans` 20/20 ·
`scripts/test-creative-catalog.mjs` 3/3 · `test-mcp-rc1-scope` PASS (actualizado
a las banderas honestas de video) · `test-mcp-consolidacion-rc1` 66/66 ·
`test-rc1-security` y `test-draft-access-control` PASS · render Creative 4/4.

## Rotaciones recomendadas (titular)

1. **Gmail OAuth**: rotar client secret, revocar el refresh token impreso en
   terminales de iteraciones previas y actualizar `GMAIL_CLIENT_SECRET` /
   `GMAIL_REFRESH_TOKEN` en Vercel (el nuevo script ya no imprime valores).
2. **OpenAI**: revocar la clave `sk-proj-…` que estuvo en `.env.vercel` y
   reemplazar `OPENAI_API_KEY`/`CREATIVE_PROVIDER_KEY` en Vercel.
3. **Supabase/Postgres**: mantener el plan de
   `docs/runbooks/rc1/13-secrets-rotation.md` (service-role, JWT secret,
   contraseña Postgres) — sin cambios esta iteración.
4. **Residuos locales**: tras rotar, borrar `.env.local.bak`,
   `.env.local.backup_original`, `.env.vercel`, `.env.gmail.generated` y
   `.env.iter05-secrets.local` (o moverlos fuera del repo).

## Entregables operativos nuevos

- `scripts/worker/Dockerfile` + `scripts/worker/package.json` (Node 22 + FFmpeg).
- `docs/runbooks/vps-dokploy-video-worker.md` (servicio Dokploy, aislamiento
  preview/producción, verificación por iteración).
- `scripts/test-mcp-remote-functional.mjs`, `scripts/test-webhook-jumpseller.mjs`,
  `scripts/e2e/mobile-iter05.mjs` (reutilizables en cada iteración).
- Secretos por entorno en Vercel (preview y producción con valores distintos).
