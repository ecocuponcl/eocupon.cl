# Iteración 04 — cierre funcional y validación comercial (4Time real)

Rama: `iter04/cierre-complemento-creative`. Commits de esta iteración:
`9cc5694` (verificador MCP 14 operaciones), `9d97397` (piezas reales de
Creative), más el commit de documentación que incluye este informe.
PR #19 (onboarding) y PR #20 (Creative draft/catálogo) permanecen abiertos y
sin intervención. Migraciones: 55 archivos = 55 aplicadas en ecobase (sin drift).

## Tabla obligatoria

| Funcionalidad | Estado inicial | Corrección realizada | Prueba ejecutada | Resultado real | Evidencia verificable | Costo operativo | Bloqueos pendientes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Verificador interno MCP | Esperaba 11 operaciones y abortaba (14≠11) | `mcp/check.mjs` cubre las 14 herramientas; `demo.mjs` implementa referencia firmada, registro e importación base64 | `node server.mjs --check`; `node --test server.test.mjs` | 14/14 operaciones OK; tests 2/2 | Salida del checker y suite en el log de la sesión | 0 | Ninguno |
| Recorrido producto→cupón (Jumpseller) | Ya funcional, sin evidencia consolidada | — | MCP real: `list_catalog` (SKU 079191217672, $13.500, stock 3, foto) → `create_coupon` QA privado → `link_jumpseller_product` → `get_coupon` | Cupón QA `QA4T-CAST-2812` con `linked_product` (SKU/precio/foto/enlace) | `get_coupon` con `linked_product`; borrador visible en `/dashboard/df1cc41d-55d7-413b-8177-8bc17f07fd12` | 0 | Ninguno |
| Descuento en checkout Jumpseller | No automatizado y sin documentación | Runbook con capacidades oficiales (promociones con cupón, condiciones, planes) y recorrido alternativo sin tocar precios | Revisión de documentación oficial de promociones y webhooks | API pública no documenta crear/validar cupones; se define conciliación por webhook `(order_id, coupon_code)` como pendiente declarado | `docs/runbooks/jumpseller-descuentos.md` | 0 | Crear la promoción QA en el panel requiere titular + plan Jumpseller Pro |
| Imágenes publicitarias reales (catalog photo) | Renderer determinista existía; evidencia previa sintética | `scripts/generate-4time-assets.mjs` usa la foto real del catálogo y el cupón QA; precio «Antes $13.500 → Ahora $11.475» | Ejecución local con Sharp+QR (sin IA) | 6 PNG: draft/live × 1080×1080, 1080×1350, 1080×1920; draft marca «BORRADOR · NO PUBLICAR»; live lleva QR | `docs/reports/iteration-04-assets/iteration-04-4time-{draft,live}-{square,feed,story}.png` | 0 | Ninguno |
| Imagen subida/Canva | Flujo de panel existente (upload/imports en stdio) | Demo+checker ahora ejercitan `upload_photo`, `create_photo_reference`, `register_import`, `import_photo` | `--check` cubre las tres vías de foto | Referencia firmada, registro e importación verificados en demo; panel ya expone subir/importar | Salida del checker; `/api/creative/*` en `lib/creative/service.ts` | 0 | Paridad remota pendiente (ver fila MCP) |
| Video publicitario real | Pipeline FFmpeg solo probado con sintéticos | `scripts/generate-4time-video.py` reutiliza `compose_ad` con foto real y zoom lento | Ejecución local FFmpeg 9.1 + ffprobe | 2 MP4 H.264 1080×1920, 12 s: draft 226.560 B y live 247.239 B (QR al cupón público) | `iteration-04-4time-{draft,live}-ad-story.mp4` | 0 (CPU local) | Audio con derechos: opcional y pendiente de selección del titular |
| Distribución | QR/enlace verificados parcialmente | — | `curl` a producción | QR PNG: 200 image/png; URL cupón público: 200; URL cupón QA privado: 404 (privacidad); `get_creative_assets` entrega `share_text` e informa qué falta (imagen/publicación) | Logs curl y salida MCP `get_creative_assets` | 0 | Publicación automática Instagram/Publora deshabilitada por diseño hasta cierre Meta |
| Métricas y trazabilidad | Métricas por cupón funcionando | — | MCP `get_coupon_metrics` en cupón público vs QA | Público FZ25: vistas 2, canjes 1, compartidos 0; QA: 0/0/0. Visitas ≠ canjes confirmados; compartir ≠ publicado | Salidas MCP de esta sesión | 0 | Atribución por canal (QR/enlace) y pedidos asociados: pendientes, documentados |
| MCP remoto + ChatGPT | Funcional en 8 operaciones con OAuth real | Runbook de preparación con matriz de paridad remoto(8) vs stdio(14) | Conexión remota real desde cliente externo con DCR+PKCE; lectura de `auth.oauth_clients/consents/sessions`; políticas RLS de `coupons` | Sesión OAuth externa activa y aislada; Creative (generación/compartir) NO disponible remotamente: no se anuncia | `docs/runbooks/chatgpt-mcp-readiness.md`; consultas SQL de la sesión | 0 | Exponer ops Creative remotas; envío/aprobación del conector (titular) |
| Instagram/Meta | Botón «Pendiente de configuración» | Runbook de preparación con callbacks, permisos mínimos, variables y criterios de cierre | Revisión de código (`/api/connect`, `lib/connect`) y del estado del panel | Todo lo server-side está listo; falta crear/revisar la app Meta | `docs/runbooks/meta-instagram-app.md` | 0 (Meta podría cobrar verificación) | Crear app + App Review (titular); hasta entonces la UI no promete publicación automática |
| OAuth cuenta QA independiente | Sesión externa ligada a 4Time | — | Diseño de prueba: consentimiento QA → identidad esperada → revocación → 401 | No ejecutada: exige consentimiento humano con la cuenta QA | `docs/runbooks/chatgpt-mcp-readiness.md` (sección aceptación) | 0 | Requiere al titular completar el consentimiento QA una vez |
| Calidad de repo | — | — | `pnpm lint`; `pnpm build`; suites `tests/creative|creative-qr|plans`; regresión video Python | Lint 0 errores (6 avisos preexistentes); build OK; 20/20 tests; composición video PASS public/draft | Logs de la sesión | 0 | E2E Playwright completo queda pendiente (requiere servidor/credenciales; smoke previo existe en `tests/commerce-smoke.mjs`) |
| Kaggle | Cuota consultada antes | No se usa como «generación» | `kaggle::get_accelerator_quota` | GPU 0s/108000s, TPU 0s/72000s: solo lectura de infraestructura | Salida MCP de la sesión | 0 | Ninguno (queda como opción de cómputo, no como evidencia de generación) |

## Separación estricta de estados

- **Funcional hoy**: recorridos de campaña por dashboard y MCP (cuenta/catálogo/cupón/vínculo/métricas/piezas via stdio y panel), composición determinista de imágenes y videos con foto real, QR/enlace/copia/descarga, OAuth remoto con aislamiento verificado.
- **Experimental/no remoto**: generación y distribución de piezas vía MCP remoto (paridad pendiente), publicación social automática (flags desactivados), video con audio.
- **Pendiente de terceros/titular**: app Meta y revisión, conector ChatGPT en revisión de plataforma, promoción/cupón creado manualmente en Jumpseller, consentimiento QA final, deploy a producción de esta rama (preview primero).

## Preview

Deploy de preview de esta rama: `https://ecocupon-pqnj2nym7-ecocupon.vercel.app`
(verificado: home 200; `/api/mcp/coupons` con GET de navegador redirige a
`/integraciones` y no entrega datos; el desafío 401/`WWW-Authenticate` se
comprobó contra producción en iteraciones previas). Promoción a producción:
pendiente de autorización.
