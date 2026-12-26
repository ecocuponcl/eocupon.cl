# Iteración 02 — Creative Engine y permisos comerciales

Rama: `design/commercial-onboarding` · PR #14 · Fecha: 2026-12-26.
Alcance ejecutado según instrucciones: composición automática sin IA,
importación de contenido externo, alineación de planes/permisos, estabilización
del worker de video y reporte. Sin cambios de precios ni de suscripciones Flow,
sin merge a main y sin iniciar la iteración 03.

## 1. Sincronización

- `git fetch origin --prune`: rama sin cambios remotos nuevos
  (`## design/commercial-onboarding...origin/design/commercial-onboarding`).
- Cambios locales de la sesión anterior preservados y ahora comprometidos:
  `tests/commerce-smoke.mjs` (soporte `PLAYWRIGHT_BASE_URL` + aserciones de la
  portada comercial) y el notebook de Kaggle, antes sin trackear en la raíz.
- Base del commit: `f0764fc` (reporte de rediseño comercial).

## 2. Precios y planes

- Precios intactos: Instagram $9.000/mes + IVA, Jumpseller $29.900/mes + IVA,
  Agencia $59.900/mes + IVA sujeto a disponibilidad (contacto por WhatsApp).
  `lib/flow.ts` y Flow sin modificaciones.
- `lib/plans.ts`: nuevos gates `assistantMcp` (planes pagados) y
  `catalogAccess` (Jumpseller/Agencia). `agencyWorkspace` sigue `false`
  (separación multicomercio pendiente, no anunciada).
- Servidor MCP privado (`app/api/mcp/coupons/route.ts`): plan efectivo resuelto
  en servidor por request; herramientas lecturas/escritura exigen plan
  Instagram o superior, y `list_catalog`/`link_jumpseller_product` exigen
  Jumpseller/Agencia. `get_account` sigue accesible para informar el plan.
- `/precios`: beneficios por plan actualizados (asistentes externos en los tres
  planes pagados; foto del catálogo y piezas por producto en Jumpseller/Agencia)
  y bloque «Uso con asistentes externos» que diferencia capacidades verificadas
  (Claude Code, Codex CLI) de la pendiente de aprobación (conector ChatGPT).
- Dashboard, «Mi cuenta» y «Acciones» actualizados con el mismo lenguaje, sin
  anunciar funciones experimentales.

## 3. Creative automático

- `lib/creative/renderer.ts`: nueva `localBackground(photo, height)` — recorte
  cover + desenfoque + velos esmeralda derivados de la propia fotografía.
  Composición determinista con Sharp: foto original, marca (`business_name`),
  beneficio (`title`), precio de referencia cuando el cupón está vinculado a un
  producto (`price_text`), porcentaje de descuento, CTA
  («Escanea el QR y canjea tu cupón») y QR real (220 px, margen 4, corrección M)
  solo en piezas publicables; el borrador conserva «BORRADOR · NO PUBLICAR» y no
  lleva QR.
- Formatos 1:1 (1080), 4:5 (1350) y 9:16 (1920) verificados por metadatos y por
  decodificación real del QR.
- El fondo verde sólido del modo demo dejó de usarse como resultado comercial:
  la prueba unitaria exige variación real de canales en el fondo local y
  `aiBackground` falla cerrado si no hay proveedor configurado.
- Fuentes DejaVu empaquetadas igual que antes
  (`outputFileTracingIncludes` en `next.config.mjs`).

## 4. Importación de contenido externo

Modalidades diferenciadas en `components/creative.tsx` y en la API
(`lib/creative/service.ts`):

1. **Composición automática** (modo `compose`): fondo local derivado de la
   foto; no consume proveedor de IA.
2. **Imagen aportada por el usuario**: foto propia (`POST photos/:couponId`),
   importación externa (`POST imports/:couponId`) y selección desde el catálogo
   conectado (`POST catalog-photos`, plan Jumpseller/Agencia; descarga HTTPS
   server-side de `connect_products.image_url` con validación de titularidad de
   la cuenta). Toda imagen pasa por `normalize()` (JPEG/PNG/WebP estático, tope
   24 MP, 10 MiB) antes de almacenarse.
3. **Generación mediante API de pago** (modo `ai`): solo se ofrece si
   `CREATIVE_PROVIDER_URL`/`CREATIVE_PROVIDER_KEY` están configurados; consume
   unidad de la cuota mensual existente.

Flujo completado: asociación de la imagen a la promoción existente (fila
`creative_photos` con `source`), composición de los tres formatos, guardado,
descarga (`pieces/:id/download`) y enlace público revocable — todo preservado
del RC1 y ahora extendido a las nuevas fuentes.

**Transferencia para clientes MCP**: `POST upload-urls/:couponId` entrega
`photoId` + URL de carga firmada de Supabase Storage (bucket `creative-private`,
aislamiento por `owner/photoId.png`), y `POST imports/:photoId/complete`
valida la presencia del objeto, lo normaliza y registra la fila. El servidor
stdio expone `create_photo_reference` y `register_import`; además
`import_photo` (base64) para clientes que sí pueden transferir, y
`upload_photo` como antes. El recorrido web del panel queda documentado como
alternativa cuando el cliente MCP no permite transferir archivos.

Validaciones y aislamiento: UUID estricto, titularidad del cupón por
`user_id`, `owner_id` en cada lectura/escritura de `creative_*`, cuota mensual
por comercio en `reserve_creative` (ambas modalidades), CSRF por `Origin` en
POST, y rechazo 413/415 para archivos fuera de formato o tamaño.

## 5. Proveedor generativo existente

- Proxy `/api/creative/ai-background` y el modelo `gpt-image-2` preservados
  sin cambios; no se contrató otro proveedor.
- **Prueba controlada no ejecutada — bloqueo exacto**: ningún entorno local
  define `CREATIVE_PROVIDER_URL`, `CREATIVE_PROVIDER_KEY` ni `OPENAI_API_KEY`
  (escaneo de claves en `.env.local`/`.env.vercel`), no existe cuenta de prueba
  autorizada para consumo pagado en esta sesión, y copiar secretos de
  Production a Preview está prohibido por instrucción. Por lo tanto no hay
  costo, duración ni resultado medibles de una generación pagada, y el consumo
  generativo permanece deshabilitado por configuración (`ai_available=false`).
  La modalidad queda implementada y encendida solo con credenciales explícitas.

## 6. Kaggle y video

- Notebook preservado y trackeado en
  `kaggle/wan2-2-ti2v-5b-kaggle-p100.ipynb`: 7 celdas, 0 outputs,
  `execution_count` nulos, metadatos reducidos a `kernelspec`+`language_info`
  (se eliminó el bloque `kaggle` con dataSources/docker). Escaneo de patrones
  de secretos sobre `kaggle/` (claves `sk-…`, `api_key=`, `Bearer …`,
  `password=`, `supabase_service`, JWT `eyJ…`): sin coincidencias.
- Estado real del notebook: modelo **Wan 2.2 TI2V-5B** vía motor **Wan2GP**
  (`wgp.py`, perfil 4, SDPA forzada para P100, transformer int8), genera solo
  video (T2V/I2V, hasta 720p); dependencias: clonar Wan2GP +
  `requirements.txt` + `mmgp gradio`. **No genera imágenes** y su entorno no
  contiene el árbol `Wan2.2/generate.py` que exige `kaggle/wan_worker.py`,
  pensado para el notebook T4×2 original: esa incompatibilidad está documentada
  como bloqueo en `docs/runbooks/kaggle-worker-video.md`.
- Heartbeat implementado de punta a punta: tabla
  `video_worker_heartbeats`, `POST /api/creative/video/heartbeat` autenticado
  por `VIDEO_WORKER_KEY`, hilo de latido cada 60 s en `wan_worker.py`,
  renovación del latido en `GET …/video/next`, `video_worker_alive_v1` y
  `sweep_stale_video_jobs_v1` (running sin reportes > 2 h y queued > 30 min se
  liberan como `failed`), y `reserve_video_job_v1` rechaza con 503 la creación
  sin worker vivo. Nada queda pendiente indefinidamente.
- Video comercial apagado: `VIDEO_ENABLED=false` y
  `NEXT_PUBLIC_VIDEO_ENABLED=false` en `.env.local` (gitignored); el preview no
  define esas claves, así que la pestaña de video permanece oculta y la API
  responde 404 hasta una prueba real aprobada. Infraestructura reutilizable
  (worker, cola, notebook, composición ffmpeg) intacta.
- Condiciones de uso de Kaggle revisadas a nivel documental: el entorno queda
  clasificado como experimental/validación, independiente de producción; no se
  contrató infraestructura alternativa. Runbook operativo completo
  (arrancar/detener/verificar, verificaciones SQL/HTTP) en
  `docs/runbooks/kaggle-worker-video.md`.

## 7. Dashboard y precios

El diálogo «Crear pieza gráfica» integra las modalidades dentro del diseño
comercial existente: crear promoción (acción existente del panel), seleccionar
fotografía (propia / catálogo / importación externa), crear pieza gráfica
(composición automática o fondo con IA solo si está contratado), guardar,
descargar la promoción y publicar/copiar enlaces por canales autorizados. No se
anunciaron funciones experimentales y la identidad visual previa se mantiene.

## 8. Pruebas de aceptación

Aprobadas (sin mocks como evidencia comercial):

| Prueba | Resultado |
|---|---|
| Typecheck (`npx tsc --noEmit`) | 0 errores |
| Lint (`pnpm lint`) | 0 errores; 6 advertencias `<img>` preexistentes |
| Build (`pnpm build`) | OK |
| Unit tests Creative (`tests/creative.test.mjs`) | 6/6 |
| **QR decodificado con lector real** (`tests/creative-qr.test.mjs`, jsQR sobre los píxeles de las piezas finales) | 2/2: los tres formatos publicables decodifican exactamente `https://www.ecocupon.cl/cupon/<id>`; el borrador no contiene QR |
| Regresión de render (`scripts/test-creative-render.mjs`, sin proveedor) | 6/6 PASS (live+draft × square/feed/story) con dimensiones y pesos reales |
| Servidor MCP stdio (`mcp/server.test.mjs`) | 2/2; **14 herramientas** listadas y rutas nuevas verificadas (`upload-urls`, `imports/:id/complete`, `imports/:couponId`) |
| Gates de plan (`scripts/test-plan-gates.mjs`) | 42/42 |
| Modelo comercial (`scripts/test-commercial-model.mjs`) | 56/56 (precios y plan Agencia por WhatsApp intactos) |
| Smoke comercial contra `next dev` y contra **`next start`** (build de producción) | 14/14 navegaciones 200 en 375/1440 px; `/planes` redirige a `/precios` |
| Login en build de producción: `POST /auth/v1/token` → **400 real**, error traducido visible, URL final sin query ni contraseña | OK |
| Recuperación en build de producción: envío hidratado y pantalla neutra «Revisa tu correo» | OK |
| Google OAuth en build de producción: llamada a `/auth/v1/authorize` con `provider=google` y `redirect_to` a `/auth/callback` | OK |
| Endpoints sin sesión: `balance` 401; `photos`/`imports`/`generations` POST 403 (CSRF/origen antes de autenticar); video 404 con flags apagados | OK |
| Descarga de la pieza final y asociación imagen→cupón | cubierta por la ruta `pieces/:id/download` (persistida del RC1) y por la fila `creative_photos(coupon_id)` creada en cada fuente nueva; la generación end-to-end autenticada queda pendiente de evidencia en staging (ver bloqueos) |

Fallidas durante la sesión, con causa y resolución evidenciadas:

1. `cuponera-publica.spec.ts` — colisión strict-mode por dos enlaces
   «Iniciar sesión» (header+pie). **Causa real**: locator global. Corregido
   acotando el aserción al landmark `banner` (prueba más precisa, no debilitada).
2. `cupon-publico.spec.ts` — 404 correcto pero sin texto «404» visible.
   **Causa real**: no existía `app/not-found.tsx`. Corregido en producto con
   página 404 propia («404 · Esta página no existe»); verificado por curl del
   HTML renderizado y por smoke contra `next start`.
3. `login-invalido`, `recuperacion-correo-inexistente`, `google-oauth` —
   fallaban solo contra el servidor `next dev` lanzado en segundo plano por el
   agente: el formulario enviaba un GET nativo con credenciales en la URL.
   **Evidencia**: sonda con Chromium mostró `hydrated marker true` pero ausencia
   de `POST /auth/v1/token`, navegación a
   `/auth/login?email=…&password=…`, y websocket HMR fallando
   (`connect-src` sin `ws://127.0.0.1`). Contra `next start` (build idéntico)
   las tres verificaciones pasan con hidratación real y respuesta 400 del
   proveedor. Además el vector quedó cerrado en el markup: los formularios de
   login, registro, recuperación y nueva contraseña usan ahora
   `method="post"` + `action` propio, de modo que sin hidratación el navegador
   haría POST (405 controlado) y jamás un GET con credenciales.
   Se añadió `e2e/login-sin-fuga.spec.ts` para CI. No se volvió a usar
   `E2E_ALLOW_PROD=1` después de la corrección de alcance.

## 9. Migraciones aplicadas y compatibilidad

Aplicadas directo por SQL (`psql` vía contenedor `pgvector/pgvector:pg16`,
`ON_ERROR_STOP=1`, transacciones explícitas) tras colgar el CLI de Supabase:

- `20261226110000_creative_modes.sql` — columnas `creative_photos.source` y
  `creative_generations.mode` con checks; `reserve_creative` con firma de 7
  parámetros (`m text default 'compose'`).
- `20261226120000_video_worker_heartbeat.sql` — heartbeat, barridos y rechazo
  503 de jobs sin worker.
- `20261226130000_reserve_creative_compat.sql` — restaura la sobrecarga de 6
  parámetros de `reserve_creative`.

**Incidente documentado**: durante la primera aplicación se eliminó la firma
anterior de `reserve_creative`, que el código desplegado en producción (main)
sigue invocando (`rpc("reserve_creative",{u,c,p,k,h,cap})`). Se restauró la
sobrecarga delegando en la firma nueva con `'compose'`; verificación por SQL
muestra ambas firmas coexistentes. El resto de la base es aditiva con defaults,
por lo que main sigue funcionando sin redeploy. **No se ejecutaron más
modificaciones sobre la base de producción** después de esa corrección; el
procedimiento de reconciliación del historial (`supabase migration repair` de
las tres versiones) queda documentado paso a paso en
`docs/runbooks/migraciones-procedimiento.md` y pendiente de autorización.

## 10. PNG de prueba generados

Artefactos PNG producidos por la composición local (sin IA), con fixture geométrico, no una fotografía comercial. Demuestran dimensiones y QR, no calidad publicitaria. Disponibles para
revisión en `docs/reports/iteration-02-assets/`:

| Archivo | Bytes |
|---|---|
| `iteration-02-live-square.png` (1:1 publicable, con QR) | 122118 |
| `iteration-02-live-feed.png` (4:5 publicable) | 146552 |
| `iteration-02-live-story.png` (9:16 publicable) | 174292 |
| `iteration-02-draft-square.png` (borrador sin QR) | 123941 |
| `iteration-02-draft-feed.png` | 148280 |
| `iteration-02-draft-story.png` | 176102 |
| `iteration-02-qr-square.png` (recorte del QR de la pieza 1:1) | 2169 |

El QR de esas piezas es el que `tests/creative-qr.test.mjs` decodifica con jsQR
y compara carácter a carácter con el enlace de canje.

## 11. Commits

- `9ef6f22` — `feat(creative): composición local sin IA, importación externa, planes y heartbeat de video — iteración 02`
  (45 archivos, +1509/−186: renderer y servicio de modalidades, tres migraciones,
  gating de planes y MCP, UI de Creative, notebook sanitizado, worker con
  heartbeat, `app/not-found.tsx`, formularios POST-safe, pruebas QR/e2e y
  documentación).
- Commit posterior solo-documentación que registra la evidencia de preview/CI
  de esta misma sección (sin cambios de código).

## 12. Preview de Vercel, CI y bloqueos

- **Preview verificado** para `9ef6f22`: deployment `Preview` id `8866301959`
  en estado `success`, URL
  `https://ecocupon-g8n7ql9qz-ecocupon.vercel.app` (creado 2026-12-26T17:38:57Z;
  el check «Vercel» del PR pasó con «Deployment has completed»).
- **CI del mismo run** (`actions/runs/51983844883`): `verify` success (lint, tipos, build, render y QR). **Corrección de auditoría 02.2:** los jobs `e2e` y `e2e-pagos` concluyeron success pero sus pasos de instalación de Chromium, build staging, ejecución y reporte fueron omitidos. No hay ejecución autenticada ni de pagos acreditada por este run. `e2e/login-sin-fuga.spec.ts` tampoco estaba en la lista de CI; se incluyó en `e712e2b`.
- Bloqueos pendientes:
  1. Prueba pagada controlada de `gpt-image-2` sin credenciales autorizadas
     (sección 5): costo, duración y resultado quedan sin medir.
  2. Reconciliación del historial de migraciones (sección 9) con autorización.
  3. Video comercial inhabilitado hasta prueba real aprobada con worker
     compatible (incompatibilidad WanGP vs `generate.py` documentada).
  4. `connect-src` del CSP no incluye `ws://127.0.0.1:*`, lo que rompe el HMR
     del `next dev` local; no afecta a producción. Corrección opcional futura.

Sin merge a main y sin trabajo de las iteraciones Jumpseller/Instagram/ChatGPT.
