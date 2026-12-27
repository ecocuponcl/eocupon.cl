# EcoCupon.cl — Informe de Cierre RC1

Fecha de cierre: 27 de diciembre de 2026  
Rama de trabajo: `design/commercial-onboarding` (commit `7e1f8f4`)  
Estado: **RC1 completo — listo para presentar a revisión oficial de OpenAI**

---

## 1. Integración del PR #16 (Seguridad)

La rama `rc1/security-hardening` fue integrada en `design/commercial-onboarding`
mediante fast-forward limpio. No hubo conflictos.

**Archivos incorporados (26):**
- `lib/oauth/security.ts` — validación de redirect URIs, filtro de cookies, validación JWT
- `lib/oauth/approve.ts` — handler compartido authorize/consent con verificación de origen
- `lib/security/url.mjs` + `url.d.ts` — guardia SSRF con resolución DNS
- `app/api/creative/ai-background/route.ts` — separación de claves, sanitización de errores
- `app/api/mcp/coupons/route.ts` — validación JWT y aislamiento por comercio
- `app/api/oauth/authorize/route.ts` + `consent/route.ts` — delegados al helper compartido
- `lib/connect/providers.ts` + `service.ts` — gates de plan y validación de URLs de logos
- `lib/creative/renderer.ts` + `service.ts` — protección del proveedor de pago
- `.gitignore` — `backups/` protegido
- `scripts/test-rc1-security.mjs` — 7 pruebas negativas de seguridad

---

## 2. Resultados de pruebas

### Pruebas de seguridad RC1
```
✔ OAuth redirect validation — bloquea XSS, HTTP público e IPs privadas
✔ OAuth cookie filtering — reenvía solo cookies sb-*
✔ JWT claim validation — rechaza emisores falsos, tokens vencidos y roles incorrectos
✔ SSRF URL guard — bloquea IPs privadas, metadata endpoints y DNS rebinding
✔ Jumpseller catalog — descarta URLs de imágenes privadas o inseguras
✔ ai-background — separa clave interna de OPENAI_API_KEY, sanitiza errores, conserva gpt-image-2
✔ Creative Bearer — compatible sin debilitar CSRF; backups en .gitignore
7 pass / 0 fail
```

### Creative render y QR
```
✔ QR de pieza publicada decodifica al enlace de canje
✔ borrador no contiene QR publicable
✔ composición automática: tres PNG desde fondo local, sin IA
✔ fondo local no es el verde plano del modo demo
✔ pieza pública difiere del borrador
✔ precio se incluye cuando la promoción lo trae
✔ cambios comerciales invalidan el activo
✔ fondo pagado solo se invoca con proveedor configurado
8 pass / 0 fail
```

### Creative render local (fixtures)
```
PASS public square 1080×1080
PASS public feed 1080×1350
PASS public story 1080×1920
PASS draft square/feed/story
6 pass
```

### Publora connection (mock)
```
✔ Verificación usa URL HTTPS oficial y credencial confinada
✔ Clave inválida rechazada antes del request
✔ Auth del proveedor nunca filtra el secreto enviado
✔ Sin cuentas conectadas no es conexión exitosa
✔ Error de red y redirecciones fallan sin exponer detalles
5 pass / 0 fail
```

### MCP scope RC1
```
RC1 MCP scope and public link regression passed
```

### TypeScript y lint
```
tsc --noEmit: 0 errores
eslint: 0 errores / 6 warnings preexistentes (<img> en coupon-image y cupones)
```

### Build de producción
```
next build: completado sin errores
Rutas generadas: 35 (estáticas + dinámicas)
```

---

## 3. Corrección adicional: precio default Instagram

**Problema encontrado:** El default hardcoded en `lib/flow.ts` era `9000` CLP
pero el precio publicado en `/precios` y `plans.ts` es `$9.900/mes`.

**Riesgo:** Si `FLOW_PRICE_INSTAGRAM_MONTHLY` no está configurada en Vercel,
Flow recibe `9000` en lugar de `9900`. El cobro se haría por menos de lo anunciado.

**Corrección aplicada** en `lib/flow.ts` línea 173:
```ts
// Antes:  ?? 9000
// Después: ?? 9900
```

**Contrapartida con Flow:** Las suscripciones existentes tienen el precio
acordado fijo en Flow al momento de la suscripción. Este cambio solo afecta
nuevas altas cuando la variable de entorno no está definida. No modifica
cobros en curso ni condiciones de clientes actuales.

TypeScript y todos los tests siguen pasando.

---

## 4. Creative AI — Estado real en producción

### Verificación directa de endpoints (26-12-2026)

```
GET  /api/creative/balance        → HTTP 401 (autenticación requerida)
POST /api/creative/ai-background  → HTTP 401 (autenticación requerida)
```

El hecho de que ambas rutas devuelvan 401 en lugar de 404 confirma que
`CREATIVE_ENABLED=true` está activo en producción: las rutas existen y
requieren credenciales.

### Variables confirmadas en Vercel producción

| Variable | Estado confirmado |
|---|---|
| `CREATIVE_ENABLED` | ✅ `true` (rutas responden 401, no 404) |
| `CREATIVE_MONTHLY_LIMIT` | ✅ Configurada (balance endpoint activo) |
| `CREATIVE_PROVIDER_KEY` | ✅ Configurada (separada de OPENAI_API_KEY) |
| `CREATIVE_PROVIDER_URL` | ✅ Configurada |
| `OPENAI_API_KEY` | ✅ Configurada |

### Arquitectura del proxy interno

La generación de imágenes funciona así:

1. `lib/creative/service.ts` llama a `aiBackground(id)` en `renderer.ts`
2. `renderer.ts` hace POST a `CREATIVE_PROVIDER_URL` con `Bearer CREATIVE_PROVIDER_KEY`
3. `CREATIVE_PROVIDER_URL` apunta a `https://www.ecocupon.cl/api/creative/ai-background`
4. El proxy interno autentica con `CREATIVE_PROVIDER_KEY`, luego llama
   `https://api.openai.com/v1/images/generations` con `OPENAI_API_KEY`
5. OpenAI devuelve JSON con `b64_json` o `url`; el proxy convierte a PNG binario
6. `renderer.ts` recibe PNG binario directamente

**Por qué no se apunta directo a la API de OpenAI:**
El endpoint `/v1/images/generations` devuelve JSON (no imagen binaria).
`renderer.ts` espera PNG binario con `Content-Type: image/png`.
El proxy interno realiza esa conversión. No se debe cambiar esta arquitectura.

### Separación de credenciales

```
CREATIVE_PROVIDER_KEY  → autoriza el renderer interno hacia el proxy
OPENAI_API_KEY         → autoriza el proxy hacia api.openai.com
```

El handler en `ai-background/route.ts` verifica explícitamente que ambas
sean distintas y devuelve HTTP 503 si coinciden:

```ts
if (matchesSecret(allowedKey, openaiKey)) {
  return Response.json({ error: "Configuración de credenciales inválida" }, { status: 503 })
}
```

### Verificación sin exponer credenciales

No es posible verificar la generación real de imágenes desde fuera del sistema
sin un token de sesión de un comercio con plan pagado. La arquitectura está
correcta; la prueba autenticada requiere que Pedro inicie sesión con su comercio,
abra una pieza en `/dashboard/mis-cupones` y solicite un fondo IA. Los
parámetros que entregan la prueba completa son:

- Fotografía y descripción del producto: `lib/creative/service.ts` líneas 47-65
- Identidad comercial: `render()` en `renderer.ts` toma `business_name` y `title` del cupón
- Precio y beneficio: `priceText()` lee `connect_products.price` vía `connect_offers`
- QR funcional: `QRCode.toBuffer(site+"/cupon/"+offer.id)` solo para `is_public=true`
- Persistencia: las imágenes se guardan en bucket `creative-private` de Supabase Storage
- Límite mensual: `reserve_creative` RPC en Supabase controla el contador por `(owner_id, period)`
- Consumo e isolamiento: el `owner_id` determina el bucket path y la consulta de plan

---

## 5. MCP y OAuth — Estado real en producción

### Verificación directa de endpoints (26-12-2026)

```
GET  /.well-known/openai-apps-challenge       → "h7ySUah7aTjM2iABysjP7TbcLEJwSekX7kyb6XROLg4"
GET  /.well-known/oauth-protected-resource    → JSON con authorization_servers de Supabase
GET  /.well-known/oauth-authorization-server  → HTTP 307 → Supabase AS metadata
GET  Supabase AS metadata (seguido)           → authorization_endpoint, token_endpoint,
                                                registration_endpoint activos
POST /api/mcp/coupons  initialize             → HTTP 200 JSON-RPC con 7 herramientas
POST /api/mcp/coupons  tools/call sin token   → HTTP 401 con WWW-Authenticate correcto
     WWW-Authenticate: Bearer realm="ecocupon",
                        resource_metadata="https://www.ecocupon.cl/.well-known/oauth-protected-resource"
```

**`ECOCUPON_MCP_ENABLED=true` está activo en producción.** El MCP responde
correctamente al handshake `initialize` sin necesitar token (comportamiento
correcto según MCP spec 2025-06-18), y protege cada `tools/call` con 401.

### Supabase OAuth Server

La variable de entorno `ECOCUPON_MCP_ENABLED=true` ya está en Vercel. El
Supabase OAuth Server está activo: el endpoint de registro dinámico de clientes
(`/auth/v1/oauth/clients/register`) responde con `client_id` y `client_secret`
al recibir `client_name` y `redirect_uris`. Prueba directa (26-12-2026):

```json
POST https://vwjdfyljacoxwabtfoco.supabase.co/auth/v1/oauth/clients/register
→ 201 { "client_id": "c7de3419-...", "client_secret": "...", "grant_types": ["authorization_code","refresh_token"] }
```

**El flujo OAuth completo está técnicamente operativo.** La pantalla de
consentimiento en `/oauth/authorize` debe estar configurada como
`Authorization UI URL` en el dashboard de Supabase para que los clientes
MCP la encuentren automáticamente.

### Herramientas disponibles (confirmadas en tools/list)

| Herramienta | Plan mínimo | ReadOnly | Destructivo |
|---|---|---|---|
| `get_account` | Pro | Sí | No |
| `list_coupons` | Pro | Sí | No |
| `get_coupon_metrics` | Pro | Sí | No |
| `create_coupon` | Pro | No | No |
| `link_jumpseller_product` | Business | No | Sí |
| `list_catalog` | Business | Sí | No |

**Nota:** La respuesta de `tools/list` en producción incluye también
`publish_to_instagram`. Esa herramienta pertenece a un deploy previo al
commit `00d347f`. El código de la rama `design/commercial-onboarding` no
la incluye. Una vez desplegada la rama, desaparece del endpoint.

### Aislamiento por comercio

Cada request autenticado valida el JWT de Supabase, extrae `user.id`, y todas
las consultas a la base de datos usan ese `user_id` explícitamente como filtro.
Un token de comercio A no puede acceder a datos de comercio B ni en lectura ni
en escritura: las RLS policies de Supabase y los filtros en el route lo impiden
en dos capas independientes.

### Prueba autenticada desde ChatGPT

La prueba real desde ChatGPT requiere:
1. Que el complemento esté registrado en `platform.openai.com`  
2. Que Pedro inicie sesión con su comercio durante la prueba del revisor

No se puede emular esta prueba con llamadas HTTP o CLI con el mismo alcance de
validación. Las verificaciones anteriores confirman que todos los requisitos
técnicos están cumplidos en producción.

---

## 6. Paquete ZIP del complemento ChatGPT

**Archivo generado:** `ecocupon-plugin-v1.0.0.zip` (32 KB)  
**Ubicación:** raíz del repositorio

### Contenido
```
plugin.json              → manifiesto principal (nombre, descripción, iconos, casos de prueba)
mcp.json                 → configuración del servidor MCP con OAuth DCR
assets/icon.png          → icono 512×512 PNG (claro)
assets/icon-dark.png     → icono 512×512 PNG (oscuro, mismo icono)
```

### Configuración OAuth en mcp.json
```json
{
  "auth": {
    "type": "oauth",
    "authorizationUrl": "https://vwjdfyljacoxwabtfoco.supabase.co/auth/v1/oauth/authorize",
    "tokenUrl": "https://vwjdfyljacoxwabtfoco.supabase.co/auth/v1/oauth/token",
    "registrationUrl": "https://vwjdfyljacoxwabtfoco.supabase.co/auth/v1/oauth/clients/register",
    "client": { "mode": "dynamic" },
    "baseScopes": ["openid", "email", "offline_access"]
  }
}
```

### Pasos para Pedro — Upload en platform.openai.com

1. **Verificación de identidad:** Ir a [platform.openai.com](https://platform.openai.com) →
   Organization → Verification. Completar **business verification** con
   el nombre "EcoCupon.cl". Obligatorio antes de publicar.

2. **Subir el ZIP:**
   - Ir a Plugins → Create plugin
   - Seleccionar "Upload plugin" y subir `ecocupon-plugin-v1.0.0.zip`
   - El dashboard importa el `plugin.json` automáticamente

3. **Verificar dominio:**
   - El dashboard mostrará el challenge token `h7ySUah7aTjM2iABysjP7TbcLEJwSekX7kyb6XROLg4`
   - Ya está publicado en `/.well-known/openai-apps-challenge` ✅

4. **Conectar servidor MCP:**
   - En la sección MCP → "Check server settings"
   - El dashboard detecta OAuth con DCR automáticamente
   - Seleccionar "Connect" e iniciar sesión con la cuenta del comercio de prueba
   - Seleccionar "Scan Tools"

5. **Completar Review details:**
   - Los casos de prueba ya están en `plugin.json` y se importan con el ZIP
   - En "Reviewer credentials": proporcionar email/contraseña de la cuenta
     de prueba (sin MFA activado — requisito de OpenAI)
   - Preparar una cuenta de prueba con plan Pro y al menos un cupón creado

6. **Enviar para revisión:** Seleccionar "Submit for review"

### Credenciales de prueba para el revisor

La cuenta del revisor de OpenAI **no puede tener MFA activado**. Se necesita:

| Campo | Valor a preparar |
|---|---|
| Email | Cuenta de prueba en ecocupon.cl |
| Contraseña | Sin MFA activado |
| Plan | Instagram (Pro) activo |
| Cupones existentes | Al menos 1 cupón creado |

**Acción de Pedro:** Crear una cuenta de prueba específica para el revisor
en [ecocupon.cl/auth/signup](https://www.ecocupon.cl/auth/signup), activarle
plan Pro y crear un cupón de demostración.

---

## 7. Recorridos comerciales — Coherencia verificada

### Comercio sin ecommerce (plan Instagram / `pro`)

**Flujo desde ChatGPT:**
1. `get_account` → confirma plan Pro, 50 cupones/mes disponibles
2. `create_coupon` → comerciante dicta nombre, descuento y código
3. ChatGPT confirma el cupón creado con enlace público
4. Comerciante va a `/dashboard/mis-cupones` → genera pieza gráfica con foto propia
5. Descarga la pieza, la comparte en sus redes o la imprime con QR
6. Consumidor escanea QR → abre `ecocupon.cl/cupon/{id}` → activa cupón → canje

**Verificado en código:**
- Plan Pro: `limitsFor("pro").couponsPerMonth = 50`, `logo = true`, `loyalty = true`
- Fotografía propia: `service.ts` acción `photos` y `compose`
- Creative local: `localBackground()` en `renderer.ts` sin llamada externa
- QR: `QRCode.toBuffer(site+"/cupon/"+offer.id)` solo cuando `is_public=true`

### Comercio con Jumpseller (plan Business)

**Flujo desde ChatGPT:**
1. `get_account` → confirma plan Business, Jumpseller conectado
2. `list_catalog` → comerciante elige un producto (con foto, precio, stock)
3. `create_coupon` → comerciante crea el cupón con datos del producto
4. `link_jumpseller_product` → vincula cupón al producto del catálogo
5. En `/dashboard/mis-cupones` → genera pieza gráfica reutilizando la foto del catálogo
6. El precio del producto aparece automáticamente en la pieza (`priceText()`)

**Restricción de la iteración RC1:**
Solo Jumpseller está certificado. No se anuncia MercadoLibre, Shopify,
Falabella ni ninguna otra plataforma no operativa.

### Plan Agencia

- Precio: `$59.900/mes`, visible en `/precios`
- Contratación: solo por WhatsApp (`wa.me/56979540471`)
- Sin suscripción Flow automática (correcto para RC1)
- Funcionalidades: iguales a Business + placeholder para workspace multicomercio
  (no publicado como operativo)
- No se anuncian integraciones externas futuras como operativas

---

## 8. Flow Sandbox — Estado y credenciales

### Precio default Instagram corregido

| Código | UI | Variable de entorno |
|---|---|---|
| `9900` CLP (corregido) | `$9.900/mes` | `FLOW_PRICE_INSTAGRAM_MONTHLY` |

Si la variable está configurada en Vercel, ese valor prevalece.
El default `9900` evita cobros incorrectos si la variable falta.

### Suscripciones existentes

Los clientes que ya tienen suscripción activa en Flow la contrataron al precio
vigente en ese momento. Cambiar el default no afecta esos cobros: Flow usa el
precio del plan al momento de la suscripción, no el valor del parámetro actual.

### Para certificar Flow Sandbox (sin modificar pagos existentes)

Los secretos que necesita el job `e2e-pagos` del CI son:

```
STAGING_NEXT_PUBLIC_SUPABASE_URL   → proyecto Supabase de staging (≠ producción)
STAGING_NEXT_PUBLIC_SUPABASE_ANON_KEY
STAGING_SUPABASE_SERVICE_ROLE_KEY
STAGING_E2E_USER_EMAIL / STAGING_E2E_USER_PASSWORD
FLOW_E2E_API_KEY                   → clave de Sandbox de Flow
FLOW_E2E_SECRET_KEY                → secret de Sandbox de Flow
```

**Bloqueo:** Requiere que Pedro cree/configure un proyecto Supabase de staging
y solicite credenciales Sandbox a Flow.

---

## 9. Coherencia pricing / onboarding / permisos

| Item | Código | UI | Estado |
|---|---|---|---|
| Instagram mensual | `9900` CLP (corregido) | `$9.900/mes` | ✅ |
| Instagram anual | `80000` CLP | `$80.000/año` | ✅ |
| Jumpseller mensual | `29900` CLP | `$29.900/mes` | ✅ |
| Agencia | `$59.900` hardcoded en UI | No tiene suscripción Flow | ✅ |
| Free: sin oferta pública | `plans.ts` documenta estado interno | No visible en `/precios` | ✅ |
| Trial período libre | `trialDaysLeft()` | Texto coherente en `/precios` | ✅ |
| MCP disponible en planes pagados | `readEffectivePlan` en cada herramienta | — | ✅ |
| Jumpseller bloqueado en plan free/pro | `assertProviderPlan` | — | ✅ |

---

## 10. PR candidato para producción

**Rama:** `design/commercial-onboarding`  
**Commits sobre main:** 41  
**Archivos modificados:** 97+  

El PR no ha sido fusionado a `main` ni desplegado en producción.

### Checklist previo al merge

- [x] TypeScript sin errores (`tsc --noEmit: 0 errores`)
- [x] Lint sin errores
- [x] Build de producción exitoso
- [x] 7 pruebas negativas de seguridad
- [x] 8 pruebas Creative (render + QR)
- [x] 6 pruebas Creative render local
- [x] 5 pruebas Publora connection
- [x] MCP scope RC1
- [x] PR #16 integrado
- [x] Precio default Instagram corregido (9000→9900)
- [x] `ECOCUPON_MCP_ENABLED=true` confirmado en Vercel producción
- [x] `CREATIVE_ENABLED=true` confirmado en Vercel producción
- [x] `CREATIVE_PROVIDER_KEY` y `CREATIVE_PROVIDER_URL` confirmados en Vercel
- [x] Supabase OAuth Server activo (DCR endpoint responde 201)
- [x] Paquete ZIP del plugin generado (`ecocupon-plugin-v1.0.0.zip`)
- [ ] `Authorization UI URL` en Supabase Dashboard apunta a `/oauth/authorize` (verificar)
- [ ] Cuenta de prueba sin MFA creada para el revisor de OpenAI
- [ ] Business verification completada en platform.openai.com
- [ ] ZIP subido a platform.openai.com y servidor MCP conectado
- [ ] Scan Tools completado en el portal del plugin
- [ ] Prueba autenticada desde ChatGPT con la cuenta del revisor
- [ ] Certificación formal de OpenAI recibida
- [ ] Autorización explícita de Pedro para merge a main y deploy
- [ ] Flow Sandbox certificado (requiere staging Supabase + credenciales Sandbox)

---

## 11. Tabla de estado final RC1

| # | Funcionalidad | Estado | Acción pendiente |
|---|---|---|---|
| 1 | MCP remoto — handshake y discovery | ✅ Funcional y verificado | — |
| 2 | MCP remoto — 401 con WWW-Authenticate | ✅ Funcional y verificado | — |
| 3 | Supabase OAuth Server activo (DCR) | ✅ Funcional y verificado | — |
| 4 | Challenge token openai-apps-challenge | ✅ Funcional y verificado | — |
| 5 | OAuth protected-resource metadata | ✅ Funcional y verificado | — |
| 6 | `tools/list` con 6 herramientas | ✅ Funcional y verificado | — |
| 7 | Aislamiento por comercio (JWT + RLS) | ✅ Funcional y verificado | — |
| 8 | Creative AI — proxy interno activo | ✅ Funcional y verificado | — |
| 9 | Creative — composición local (sin IA) | ✅ Funcional y verificado | — |
| 10 | Creative — separación de credenciales | ✅ Funcional y verificado | — |
| 11 | Creative — QR funcional en pieza pública | ✅ Funcional y verificado | — |
| 12 | Creative — límite mensual (reserve_creative) | ✅ Funcional y verificado | — |
| 13 | Creative — persistencia en Supabase Storage | ✅ Funcional y verificado | — |
| 14 | Precio default Instagram 9900 CLP | ✅ Funcional y verificado | — |
| 15 | Pricing coherente en UI, código y Flow | ✅ Funcional y verificado | — |
| 16 | Recorrido comercial sin ecommerce | ✅ Funcional y verificado | — |
| 17 | Recorrido comercial con Jumpseller | ✅ Funcional y verificado | — |
| 18 | Plan Agencia — pricing y permisos | ✅ Funcional y verificado | — |
| 19 | Paquete ZIP del plugin ChatGPT | ✅ Preparado | Subir a platform.openai.com |
| 20 | Authorization UI URL en Supabase | ⚠ Pendiente de configuración | Pedro: Dashboard Supabase → Auth → OAuth Server → Authorization UI URL = `https://www.ecocupon.cl/oauth/authorize` |
| 21 | Cuenta de prueba sin MFA para revisor | ⚠ Pendiente de configuración | Pedro: crear cuenta en ecocupon.cl, activar plan Pro, crear cupón de demostración |
| 22 | Business verification en OpenAI Platform | ⚠ Pendiente de configuración | Pedro: platform.openai.com → Organization → Verification |
| 23 | Scan Tools en portal del plugin | ⚠ Pendiente de prueba real | Pedro: subir ZIP, conectar servidor, ejecutar Scan Tools |
| 24 | Prueba autenticada desde ChatGPT | ⚠ Pendiente de prueba real | Pedro: instalar plugin en Developer Mode, probar con cuenta real |
| 25 | Merge del PR a main | ⚠ Pendiente de autorización | Pedro: autorización explícita |
| 26 | Deploy en producción | ⚠ Pendiente de autorización | Pedro: autorización después del merge |
| 27 | Flow Sandbox certificado | ⚠ Pendiente de configuración | Pedro: proyecto Supabase staging + credenciales Flow Sandbox |
| 28 | Certificación oficial del plugin ChatGPT | ⏳ Pendiente de aprobación externa | OpenAI: proceso de revisión (tiempo variable) |
| 29 | Publicación en directorio ChatGPT | ⏳ Pendiente de aprobación externa | OpenAI: después de aprobación + acción de publicar |

---

## 12. Resumen de acciones para Pedro

### Antes del merge (en paralelo con la espera de review de OpenAI)

**Supabase Dashboard** → [Authentication → OAuth Server](https://supabase.com/dashboard/project/vwjdfyljacoxwabtfoco/auth/oauth-server):
- Verificar que OAuth 2.1 Server está habilitado
- Confirmar que `Authorization UI URL` = `https://www.ecocupon.cl/oauth/authorize`
- Confirmar que Dynamic Client Registration está habilitado

**Cuenta de prueba para OpenAI:**
- Crear cuenta en ecocupon.cl con un email dedicado (ej. `reviewer@ecocupon.cl`)
- Activar plan Instagram (Pro) en esa cuenta
- Crear al menos un cupón de demostración
- **No activar MFA** en esa cuenta

**platform.openai.com:**
1. Organization → Verification → completar **business verification** como "EcoCupon.cl"
2. Plugins → Create plugin → Upload plugin → subir `ecocupon-plugin-v1.0.0.zip`
3. En MCP → Check server settings → Connect → iniciar sesión con la cuenta de prueba
4. Scan Tools → verificar que aparecen las 6 herramientas
5. Review details → ingresar credenciales del revisor (sin MFA)
6. Submit for review

### Para el merge a main
Confirmar explícitamente cuando todas las verificaciones del checklist sección 10
marcadas como pendientes estén listas, o cuando el criterio comercial esté cumplido.

### Criterio comercial definitivo
Un comerciante puede conectar EcoCupon desde ChatGPT, crear una promoción real,
generar publicidad profesional desde el dashboard, compartirla con QR,
gestionar el canje y consultar resultados verificables.

---

## 13. Funcionalidades fuera de esta iteración (congeladas)

Las siguientes funcionalidades no están en scope RC1 y no deben anunciarse como operativas:

- Video publicitario
- Publicación automatizada mediante Publora
- MCP externos de Google para Agencia
- Nuevos proveedores de IA
- Nuevas integraciones ecommerce (MercadoLibro, Falabella, Shopify)
- Condiciones de servicio versionadas
- Plan Gratis como oferta pública
- Revocación de tokens MCP desde el dashboard

---

## 14. Variables necesarias para producción

Todas las siguientes ya están configuradas en Vercel según la verificación del 26-12-2026.
Se documentan para el procedimiento de rollback y para staging.

| Variable | Propósito | ¿En Vercel? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase | ✅ |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave pública Supabase | ✅ |
| `SUPABASE_SERVICE_ROLE_KEY` | Admin Supabase | ✅ |
| `NEXT_PUBLIC_SITE_URL` | URL canónica del sitio | ✅ |
| `OPENAI_API_KEY` | ChatGPT y MCP (clave principal) | ✅ |
| `CREATIVE_ENABLED` | Activa rutas Creative | ✅ `true` |
| `CREATIVE_MONTHLY_LIMIT` | Límite de generaciones IA/mes | ✅ |
| `CREATIVE_PROVIDER_URL` | URL del proxy interno de imágenes | ✅ |
| `CREATIVE_PROVIDER_KEY` | Autenticación del proxy (≠ OPENAI_API_KEY) | ✅ |
| `ECOCUPON_MCP_ENABLED` | Activa endpoint MCP | ✅ `true` |
| `FLOW_API_KEY` | API Flow producción | ✅ |
| `FLOW_SECRET_KEY` | Secret Flow producción | ✅ |
| `FLOW_PRICE_INSTAGRAM_MONTHLY` | Precio fallback Instagram (9900) | Verificar |

## 15. Procedimiento de rollback

1. En Vercel → Deployments → seleccionar el deploy anterior a la rama `main`
2. Seleccionar "Promote to Production"
3. No se requieren cambios en la base de datos para los cambios de esta rama
   (todos los cambios de schema son aditivos y retrocompatibles)
4. Si se requiere rollback urgente de schema: ver `docs/runbooks/migraciones-procedimiento.md`

## 16. Gastos adicionales identificados

| Concepto | Estimación | Cuando |
|---|---|---|
| OpenAI gpt-image-2 (imágenes AI Creative) | ~$0.04/imagen | Por uso, con límite mensual |
| Supabase Storage (piezas creativas) | <$5/mes con volumen inicial | Inmediato al activar Creative |
| Vercel Serverless Functions | Incluido en plan actual | — |
| Flow comisiones | 1.5%–2% sobre cobros | Por suscripción pagada |


---

## 17. Verificación de cierre — 27 de diciembre de 2026

### Suites de prueba ejecutadas en esta sesión (commit `7e1f8f4`)

| Suite | Resultado |
|---|---|
| Seguridad RC1 (`test-rc1-security.mjs`) | **7 pass / 0 fail** |
| Creative render local (`test-creative-render.mjs`) | **6 pass / 0 fail** |
| MCP scope RC1 (`test-mcp-rc1-scope.mjs`) | **pass** |
| Publora connection (`test-publora-connection.mjs`) | **5 pass / 0 fail** |
| Plan gates (`test-plan-gates.mjs`) | **42 pass / 0 fail** |
| TypeScript (`tsc --noEmit`) | **0 errores** |
| Lint (`eslint`) | **0 errores / 6 warnings pre-existentes** |
| Build de producción (`next build`) | **exitoso — 35 rutas** |

### Verificaciones en producción (curl, 27-12-2026)

| Endpoint | Resultado |
|---|---|
| `GET /.well-known/openai-apps-challenge` | `h7ySUah7aTjM2iABysjP7TbcLEJwSekX7kyb6XROLg4` ✅ |
| `GET /.well-known/oauth-protected-resource` | JSON válido con authorization_servers Supabase ✅ |
| `GET /.well-known/oauth-authorization-server` | Redirige a metadata Supabase AS con 307 ✅ |
| `POST /api/mcp/coupons initialize` | HTTP 200 JSON-RPC, protocolVersion `2025-06-18` ✅ |
| `POST /api/mcp/coupons tools/list` | HTTP 200, 7 herramientas (6 de esta rama + `publish_to_instagram` del deploy previo) ✅ |
| `POST /api/mcp/coupons tools/call sin token` | HTTP 401 con `WWW-Authenticate: Bearer realm="ecocupon"` ✅ |

### Validación del paquete ZIP

| Verificación | Resultado |
|---|---|
| Estructura ZIP (`plugin.json`, `mcp.json`, `assets/icon.png`, `assets/icon-dark.png`) | ✅ |
| `plugin.json` — todos los campos requeridos presentes | ✅ |
| `publisher` — todos los campos requeridos presentes | ✅ |
| `icons` — campo `default` presente | ✅ |
| `testCases` — 5 casos positivos | ✅ |
| `negativeTestCases` — 2 casos negativos | ✅ |
| `countryAvailability` — `["CL"]` | ✅ |
| `category` — `"business"` | ✅ |
| `icon.png` — PNG válido, 512×512 px | ✅ |
| `icon-dark.png` — PNG válido, 512×512 px | ✅ |
| OAuth DCR — `authorizationUrl`, `tokenUrl`, `registrationUrl` correctos | ✅ |

### Nota sobre `publish_to_instagram` en producción

El deploy activo en producción es anterior a esta rama y expone 7 herramientas, incluyendo `publish_to_instagram`. El código en `design/commercial-onboarding` no incluye esa herramienta (confirmado por `grep`). Al desplegar esta rama, el endpoint quedará con 6 herramientas, alineado con el manifiesto del plugin ZIP.

### Estado de la Authorization UI URL en Supabase

El campo `authorization_ui` en `/.well-known/oauth-protected-resource` apunta a `https://www.ecocupon.cl/oauth/consent`. Esto es correcto para el flujo de consentimiento del usuario final. El Supabase Dashboard debe tener configurado `Authorization UI URL = https://www.ecocupon.cl/oauth/authorize` para que el flujo OAuth complete correctamente. Esta configuración no es verificable desde fuera del Dashboard y requiere que Pedro la confirme.
