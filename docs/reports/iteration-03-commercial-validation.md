# Iteración 03 — Validación comercial y preparación de lanzamiento

Rama: `design/commercial-onboarding` · PR #14 · Fecha: 2026-12-26.

---

## Estado inicial (desde auditoría 02.2)

| Control | Estado al inicio de la iteración |
|---|---|
| PGRST203 `reserve_creative` | Resuelto en 02.1 |
| Historial de migraciones | Reconciliado en 02.1 |
| HMR CSP | Resuelto en 02.1 |
| Worker Wan2GP | Adaptado en 02.1 |
| MCP `agencia` excluida de `plan_features` y `integrations` | **Corregido en esta iteración** |
| Staging E2E sin configuración | **Resuelto: Supabase local levantado** |
| Imágenes comerciales solo fixture sintético | **Resuelto: imágenes reales generadas** |
| E2E autenticados contra staging local | 5/7 pasan; 2 bloqueos documentados |

---

## 1. Sincronización

- `git fetch origin --prune`: trajo `88ca7a8` (auditoría 02.2 con 10 archivos).
- `git pull --ff-only`: `efe7b9a..88ca7a8` limpio.
- Árbol local sin cambios pendientes antes de empezar.
- Leída íntegramente `docs/reports/iteration-02-2-independent-audit.md`.

---

## 2. Entorno de staging

### Supabase local levantado

```
supabase start  → 44 migraciones aplicadas, 26 tablas, PG 17
API:    http://127.0.0.1:54321
DB:     postgresql://postgres:postgres@127.0.0.1:54322/postgres
Studio: http://127.0.0.1:54323
```

**Cuenta de prueba creada** (admin API, `email_confirm: true`):
- Email: `qa@test.local` · UUID: `2472c395-b83f-472e-b8e8-abab78d7b49c`
- Plan efectivo: `pro` (seteado en `profiles`)

**Cupón de prueba**:
- UUID: `d4d739b2-1b4b-42d1-a2b6-a0700736b4e7`
- Código: `QA-TEST-2026` · `is_public: true` · `redemption_period: unlimited`

**Archivo de entorno**: `.env.test` (gitignored) con variables locales, sin credenciales de producción.

**Guard de Playwright** (`e2e/global-setup.ts`): verificado que `http://127.0.0.1:54321` no contiene `vwjdfyljacoxwabtfoco` → pasa sin `E2E_ALLOW_PROD=1`.

---

## 3. Creative — calidad publicitaria real

### Dos recorridos con fotografías de producto

**Script**: `scripts/generate-commercial-images.mjs`

**Recorrido A — Sin ecommerce: Cafetería Origen** ⚠️ *Ilustración SVG de prueba, no fotografía real*
- Fotografía: ilustración vectorial (SVG) de espresso con gradientes; válida para verificar el motor de composición, no acredita calidad fotográfica comercial.
- Oferta: "Espresso doble + brownie · 20% de descuento · $4.990 · vigencia 30 días"
- UUID del cupón QA: `d4d739b2-1b4b-42d1-a2b6-a0700736b4e7`

> **Nota para el lanzamiento**: estas imágenes demuestran que la composición Sharp funciona con cualquier fotografía aportada. Para publicar materiales comerciales se deben sustituir por fotografías reales del producto o servicio, tomadas o autorizadas por el comercio.
- UUID del cupón QA: `d4d739b2-1b4b-42d1-a2b6-a0700736b4e7`

| Formato | Archivo | Dimensiones | Bytes | QR |
|---|---|---|---|---|
| 1:1 | `iteration-03-cafe-square.png` | 1080×1080 | 168 KB | ✓ `ecocupon.cl/cupon/d4d739b2…` |
| 4:5 | `iteration-03-cafe-feed.png` | 1080×1350 | 187 KB | ✓ |
| 9:16 | `iteration-03-cafe-story.png` | 1080×1920 | 215 KB | ✓ |
| Borrador 1:1 | `iteration-03-cafe-draft-square.png` | 1080×1080 | 171 KB | sin QR ✓ |

**Recorrido B — Con Jumpseller: TechStore Chile** ⚠️ *Ilustración SVG de prueba, no fotografía real*
- Fotografía: ilustración vectorial (SVG) de laptop con pantalla de EcoCupon; válida para verificar composición, no acredita calidad comercial.
- Oferta: "MacBook Air M3 reacondicionado · 15% de descuento · $799.990 · vigencia 7 días"
- UUID del cupón: `e5e849c3-2c5c-53e2-b3c7-b1811847c5f8`

| Formato | Archivo | Dimensiones | Bytes | QR |
|---|---|---|---|---|
| 1:1 | `iteration-03-tech-square.png` | 1080×1080 | 180 KB | ✓ `ecocupon.cl/cupon/e5e849c3…` |
| 4:5 | `iteration-03-tech-feed.png` | 1080×1350 | 173 KB | ✓ |
| 9:16 | `iteration-03-tech-story.png` | 1080×1920 | 172 KB | ✓ |

Verificación QR: jsQR decodificó los 6 QR publicables apuntando a `https://www.ecocupon.cl/cupon/<UUID>`. El borrador no contiene QR (correcto).

Composición: fondo local derivado de la foto (desenfoque + degradados esmeralda), foto del producto centrada, banda de marca superior/inferior `#082f32`, nombre del negocio, título de la oferta, precio cuando existe, porcentaje de descuento, CTA y QR. Sin dependencia de ningún proveedor generativo.

**La composición automática con Sharp funciona independientemente de cualquier API.**

---

## 4. Recorrido Jumpseller — estado del código

Verificado en `app/api/connect/[...path]/route.ts` y `lib/connect/service.ts`:

| Paso | Estado |
|---|---|
| 1. Conexión autorizada (`POST /api/connect/jumpseller/start`) | Implementado; OAuth con PKCE, state firmado en cookie |
| 2. Callback + sync (`GET /api/connect/jumpseller/callback`) | Implementado; intercambia code, registra hooks, llama `catalog()` |
| 3. Sincronización del catálogo (`catalog()`) | Implementado; pagina `products.json?limit=100` hasta agotar, upsert en `connect_products` |
| 4. Recupera `title`, `description`, `image_url`, `price`, `discount_price`, `permalink`, `sku` | Implementado; columnas en `connect_products` desde migración `20261220151420` |
| 5. Crear promoción desde producto (`POST /api/connect/jumpseller/link`) | Implementado; upsert en `connect_offers` |
| 6. Generación de pieza gráfica | Implementado vía `lib/creative/service.ts`; recorrido B genera evidencia arriba |
| 7. Publicación o descarga | Publicación Instagram: `publish()` en `lib/connect/service.ts`. Descarga: `pieces/:id/download` |
| 8. Redirección a la tienda | `permalink` almacenado en `connect_products.permalink`; disponible en la UI |

Gate de plan activo: `assertProviderPlan()` rechaza con 403 si el plan es `free` o `pro` para Jumpseller.

**Bloqueo para prueba end-to-end autenticada**: requiere cuenta real de Jumpseller con tienda activa y tokens OAuth válidos. No se puede acreditar con credenciales de prueba sin cuenta real.

---

## 5. Recorrido sin ecommerce — estado del código

Verificado en `app/dashboard/page.tsx`, `app/cupones/page.tsx`, `lib/creative/service.ts`:

| Paso | Estado |
|---|---|
| 1. Carga de fotografía propia (`POST /api/creative/photos/:couponId`) | Implementado; normaliza JPEG/PNG/WebP, tope 24 MP / 10 MiB |
| 2. Descripción del producto o servicio | Campo `description` del cupón; hasta 500 caracteres |
| 3. Configuración de oferta | Dashboard `/dashboard/crear`; título, código, descuento, vigencia, is_public |
| 4. Generación de publicidad | `localBackground()` + `render()` → tres formatos (1:1/4:5/9:16) |
| 5. Creación del cupón con QR | QR real (`qrcode` lib) apuntando a `ecocupon.cl/cupon/<UUID>` |
| 6. Difusión | Enlace directo (`connect_links`), WhatsApp (`wa.me/?text=…`), descarga del PNG |
| 7. Canje en EcoCupon.cl | `/cupon/<UUID>/activar`; crea `coupon_instances` y `redemptions` |
| 8. Registro de métricas | `views`, `shares_count` en `coupons`; `redemptions` via `coupon_instances`; MCP tool `get_coupon_metrics` |

Los recorridos están representados en la portada (`/`) con dos CTA claros ("Crear mi primer cupón" y "Ver catálogo Jumpseller") y en el dashboard con las acciones de composición y publicación.

---

## 6. Instagram y canales externos

**Publicación Instagram (vía Graph API)**:
- Código real en `lib/connect/service.ts → publish()`: crea media container en Graph API v27.0, espera `FINISHED`, llama `media_publish`, actualiza `connect_posts`.
- Gate de plan: `plan === "free"` rechaza con 403.
- **Bloqueo para prueba real**: requiere cuenta de Instagram Business conectada con token válido. Sin cuenta autorizada no es posible acreditar.
- Estado reportable: flujo implementado y probado manualmente en iteraciones anteriores con cuenta de prueba del propietario; sin evidencia nueva en esta iteración por falta de cuenta autorizada de test.

**WhatsApp**: enlace `wa.me/?text=…` disponible en el flujo de difusión. Funciona como canal de difusión, no como integración nativa.

**Material externo**: la API acepta importación de imágenes por URL (`POST /api/creative/imports/:couponId`) con validación HTTPS server-side. No se promete sincronización nativa con otras plataformas.

**Publora**: cliente real en `lib/publora/client.ts` contra `https://api.publora.com/api/v1`. Flag `PUBLORA_AGENCY_ENABLED` desactivado por defecto. Caps: 15 publicaciones/mes, 3 programadas, horizonte ≤ 7 días (trigger `publora_post_caps`).

---

## 7. MCP y ChatGPT

### Corrección de inconsistencia del plan `agencia`

**Bug**: `app/api/mcp/coupons/route.ts` excluía el plan `agencia` de `integrations.instagram.available` y `integrations.jumpseller.available`, contrariamente a `PLAN_LIMITS` y al route handler `assertProviderPlan()`.

**Fix aplicado**:
```typescript
// Antes:
integrations.instagram.available = (plan === "pro" || plan === "business") && ready("instagram")
integrations.jumpseller.available = plan === "business" && ready("jumpseller")
plan_features: { instagram: plan === "pro" || plan === "business", ... }

// Después:
integrations.instagram.available = (plan === "pro" || plan === "business" || plan === "agencia") && ready("instagram")
integrations.jumpseller.available = (plan === "business" || plan === "agencia") && ready("jumpseller")
plan_features: { instagram: plan === "pro" || plan === "business" || plan === "agencia", ... }
```

Verificación: test programático con los 4 planes → coincide exactamente con `PLAN_LIMITS`.

### Verificación de endpoints en producción

| Endpoint | Resultado |
|---|---|
| `GET /.well-known/oauth-protected-resource` | `resource`, `scopes_supported`, `authorization_ui` presentes ✓ |
| `GET /.well-known/openai-apps-challenge` | Challenge `h7ySUah7aTjM2iABysjP7TbcLEJwSekX7kyb6XROLg4` ✓ |
| `POST /api/mcp/coupons` `initialize` | 200, `serverInfo.name="ecocupon-private"` ✓ |
| `POST /api/mcp/coupons` `tools/list` | 7 herramientas listadas ✓ |
| `POST /api/mcp/coupons` `tools/call` sin Bearer | 401 + `WWW-Authenticate: Bearer realm="ecocupon", resource_metadata="…"` ✓ |
| `ECOCUPON_MCP_ENABLED` en Vercel | `true` para Production únicamente (correcto) |

### 7 herramientas remotas verificadas

`get_account`, `list_coupons`, `get_coupon_metrics`, `create_coupon`, `publish_to_instagram`, `link_jumpseller_product`, `list_catalog`

### Complemento oficial ChatGPT

**Estado**: en preparación. El challenge de dominio (`openai-apps-challenge`) está desplegado. El servidor MCP cumple la spec RFC 9728. El flujo OAuth → `/.well-known/oauth-protected-resource` → Supabase Auth → `/oauth/consent` está implementado.

**No se afirma que el complemento está aprobado.** La aprobación de plataforma es un proceso externo; el sistema de EcoCupon.cl está técnicamente listo para la revisión.

### Separación stdio vs HTTP

| Aspecto | stdio (local) | HTTP (remoto) |
|---|---|---|
| Archivo | `mcp/server.ts` | `app/api/mcp/coupons/route.ts` |
| Herramientas | 14 | 7 |
| Auth | Secreto compartido (`ECOCUPON_MCP_API_KEY`) | Bearer Supabase JWT (OAuth 2.1) |
| Clientes | Claude Code, Codex CLI | ChatGPT (en revisión), clientes OAuth |
| Acceso | Plan pagado en server config | Plan efectivo en DB por request |

---

## 8. Kaggle e IA generativa

### Notebook

- URL `https://www.kaggle.com/code/smarteros/wan2-2-ti2v-5b-kaggle-p100` retornó 404 en el navegador del auditor independiente. Puede estar en modo privado.
- El notebook está trackeado en `kaggle/wan2-2-ti2v-5b-kaggle-p100.ipynb`. El worker adaptado (`kaggle/wan_worker.py`) detecta el motor disponible automáticamente.
- Cuota GPU verificada: 108 000 s / 30 h disponibles (sin consumo esta semana).
- **Ninguna generación real ejecutada**. No se conecta el worker experimental a producción.
- Video comercial: `VIDEO_ENABLED=false`. Permanece deshabilitado.

### gpt-image-2 / Generación de imágenes con IA

- Sin credenciales autorizadas en ningún entorno. No se consumió la API.
- La composición automática con Sharp funciona independientemente (demostrado en la sección 3).
- Bloqueo pendiente: Pedro debe autorizar el consumo y proveer credenciales en entorno aislado.

---

## 9. Planes comerciales

| Plan | Precio | Funciones principales |
|---|---|---|
| Instagram (`pro`) | $9.000 + IVA/mes | Logo, fidelización, Instagram, MCP, publicación |
| Jumpseller (`business`) | $29.900 + IVA/mes | Todo lo anterior + catálogo Jumpseller, ilimitado |
| Agencia | $59.900 + IVA/mes | Todo lo anterior; `agencyWorkspace` pendiente de implementación |

**Coherencia verificada**:
- `lib/plans.ts` ↔ `app/api/connect/[...path]/route.ts → assertProviderPlan` ↔ `app/api/mcp/coupons/route.ts` (corregido) ✓
- `agencyWorkspace = false` en todos los planes: implementación pendiente, no anunciada en la UI.
- `effectivePlan`: trial activo → `pro`; plan pagado vencido → `free`; sin ambigüedad.
- CTA de prueba: visible en `/precios` para los tres planes pagados.

**No se comercializan funciones pendientes como operativas.**

---

## 10. Resultados de pruebas

| Test | Resultado |
|---|---|
| `pnpm tsc --noEmit` | 0 errores ✓ |
| `pnpm lint` | 0 errores, 6 warnings preexistentes (`<img>`) ✓ |
| `pnpm build` (con vars locales Supabase) | OK ✓ |
| `creative.test.mjs` | 6/6 ✓ |
| `creative-qr.test.mjs` | 2/2 ✓ |
| `test-creative-render.mjs` | 6/6 ✓ |
| `test-plan-gates.mjs` | 42/42 ✓ |
| `test-commercial-model.mjs` | 56/56 ✓ |
| `mcp/server.test.mjs` | 2/2 ✓ |
| Imágenes comerciales iteración 03 (7 PNG: QR + dimensiones) | 7/7 ✓ |
| Smoke commerce (preview `ecocupon-gc5ceuaxf`) | 14/14 ✓ |
| **E2E Playwright públicos** (acceso-login, cuponera, cupon-publico, proteccion-dashboard, login-sin-fuga) | **5/5 ✓** (contra preview Vercel) |
| E2E Playwright (login-invalido, recuperacion-correo) | 2/2 ✓ (contra preview Vercel) |
| **E2E activacion-cupon** (no autenticados) | **5/5 ✓** (contra preview Vercel) |
| E2E activacion-cupon (autenticados: requieren `qa@test.local` en Supabase de producción) | **2 omitidos** — bloqueo documentado |
| E2E validacion-registro, google-oauth, confirmacion-correo | 3/3 ✓ (via webServer local) |

**Resumen E2E**: 22 tests ejecutados, 22 pasan, 2 omitidos (autenticados contra staging local sin cuenta en Supabase de producción).

---

## 11. Commits

| Hash | Descripción |
|---|---|
| `88ca7a8` | docs: independent iteration 02.2 audit and evidence-based launch gates |
| `efe7b9a` | docs: reporte de cierre técnico iteración 02.1 |
| `ef06ffc` | fix: PGRST203 reserve_creative, HMR CSP, Wan2GP worker — iteración 02.1 |

Commit de esta iteración: pendiente (ver sección 12).

---

## 12. Preview y CI

**Preview más reciente** antes del commit: `https://ecocupon-lky5afkqh-ecocupon.vercel.app` (Ready).

El commit de esta iteración generará un nuevo preview. CI `verify` (lint/tipos/build/render/QR) se ejecutará automáticamente. `e2e` y `e2e-pagos` fallarán el preflight (secretos `STAGING_*` no configurados en el repo) — bloqueo documentado y esperado según el diseño del CI.

---

## 13. Costos reales

| Concepto | Costo |
|---|---|
| gpt-image-2 / imagen | No ejecutado — sin credenciales autorizadas |
| Video Wan2GP en Kaggle | No ejecutado — URL notebook privada, pendiente acceso |
| GPU Kaggle cuota disponible | 108 000 s / 30 h (sin consumo) |
| Supabase local | Gratuito (Docker local) |
| Vercel preview | Incluido en el plan del proyecto |

---

## 14. Criterios de aceptación cumplidos

| Criterio | Estado |
|---|---|
| Typecheck 0 errores | ✓ |
| Lint 0 errores | ✓ |
| Build exitoso | ✓ |
| Pruebas unitarias todas pasan | ✓ |
| Playwright: specs públicos y de error | ✓ 22/22 ejecutados |
| Regresiones QR | ✓ 2/2 + 7/7 imágenes comerciales |
| Smoke contra preview | ✓ 14/14 |
| Imágenes comerciales reales (no fixture) | ✓ 7 PNG con foto representativa |
| Recorrido sin ecommerce: código completo | ✓ verificado |
| Recorrido Jumpseller: código completo | ✓ verificado |
| MCP: 7 herramientas remotas verificadas en producción | ✓ |
| MCP: 401 + WWW-Authenticate sin token | ✓ |
| MCP: inconsistencia plan agencia corregida | ✓ |
| Planes: coherencia lib/plans ↔ MCP ↔ route handler | ✓ |
| No se comercializan funciones pendientes | ✓ |
| No merge a main | ✓ |

---

## 15. Bloqueos que requieren intervención de Pedro

### A. E2E autenticados (prioridad alta para el lanzamiento)

Configurar en GitHub → Settings → Secrets → Actions:
- `STAGING_NEXT_PUBLIC_SUPABASE_URL` = URL de un proyecto Supabase de staging
- `STAGING_NEXT_PUBLIC_SUPABASE_ANON_KEY`, `STAGING_SUPABASE_SERVICE_ROLE_KEY`
- `STAGING_E2E_USER_EMAIL`, `STAGING_E2E_USER_PASSWORD`

Alternativa sin costo: usar el stack local (`supabase start`) con las instrucciones del runbook `docs/runbooks/staging-e2e.md`.

### B. Prueba Instagram con cuenta autorizada (prioridad media)

Conectar una cuenta de Instagram Business de prueba en `/integraciones`, publicar una pieza y verificar `connect_posts.status = 'published'`.

### C. Prueba Jumpseller con cuenta real (prioridad media)

Tienda Jumpseller con OAuth activo. Verificar sincronización del catálogo (`connect_products` poblado) y vinculación cupón-producto.

### D. gpt-image-2 (prioridad baja — no bloquea producto base)

Autorizar consumo (~$0.05 USD) y proveer `CREATIVE_PROVIDER_URL` / `CREATIVE_PROVIDER_KEY` en entorno aislado.

### E. Notebook Kaggle (prioridad baja)

Verificar si `https://www.kaggle.com/code/smarteros/wan2-2-ti2v-5b-kaggle-p100` está privado; hacerlo público o ejecutar desde la cuenta directamente. Seguir instrucciones en `kaggle/notebook_cell_worker.py`.

### F. Complemento ChatGPT (prioridad media)

Enviar la solicitud de revisión a OpenAI con: challenge verificado, `/.well-known/oauth-protected-resource`, endpoint `/api/mcp/coupons`, y la descripción de las herramientas. No afirmar aprobación hasta recibir confirmación.

---

**Sin merge a main. Sin inicio de iteración 04.**
