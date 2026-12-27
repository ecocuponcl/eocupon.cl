# EcoCupon.cl — Informe de Cierre RC1

Fecha: 26 de diciembre de 2026  
Rama de trabajo: `design/commercial-onboarding` (commit `1498296`)  
Estado: **RC1 listo para autorización de despliegue**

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

TypeScript y todos los tests siguen pasando.

---

## 4. Separación de claves Creative

La nueva ruta `app/api/creative/ai-background/route.ts` **exige** que
`CREATIVE_PROVIDER_KEY ≠ OPENAI_API_KEY`. Si son iguales devuelve HTTP 503.

**Estado actual en Vercel/producción:**
- `CREATIVE_PROVIDER_URL`: no configurada → modo AI desactivado
- `CREATIVE_PROVIDER_KEY`: no configurada → modo AI desactivado
- Creative opera en modo demo (composición local sin IA) ✅

**Para activar Creative AI en producción:**
1. Crear una clave de OpenAI dedicada exclusivamente a generación de imágenes.
2. Configurar en Vercel:
   - `CREATIVE_PROVIDER_URL=https://api.openai.com/v1/images/generations`
   - `CREATIVE_PROVIDER_KEY=<clave-dedicada>` (distinta de `OPENAI_API_KEY`)
3. Verificar que `POST /api/creative/ai-background` responde 200 antes del deploy.

No hay riesgo de regresión: sin las variables el modo AI simplemente no activa.

---

## 5. OAuth — Bloqueos externos para certificación real

### Estado de los endpoints
| Endpoint | Estado |
|---|---|
| `GET /.well-known/oauth-protected-resource` | ✅ Implementado |
| `GET /.well-known/oauth-authorization-server` | ✅ Redirige a Supabase Auth |
| `GET /.well-known/openai-apps-challenge` | ✅ Challenge `h7ySUah7…` |
| `POST /api/oauth/authorize` | ✅ Con CSRF + validación de origen |
| `POST /api/oauth/consent` | ✅ Con CSRF + validación de origen |
| `POST /api/mcp/coupons` | ✅ Requiere Bearer + JWT validado |

### Bloqueos pendientes (externos)
1. **Supabase OAuth Server**: debe estar habilitado en
   `Dashboard → Authentication → OAuth Server`. Sin esto, los clientes MCP
   encuentran el AS pero no pueden completar el login.
2. **Certificación desde ChatGPT**: la URL del plugin debe estar registrada
   y el complemento verificado en `platform.openai.com`. El challenge
   `h7ySUah7aTjM2iABysjP7TbcLEJwSekX7kyb6XROLg4` ya está publicado.
3. **Certificación desde Claude**: requiere que Anthropic apruebe el MCP
   server. Proceso externo; no hay acción de código pendiente.
4. **Prueba desde CLI local**: necesita el servidor en producción con
   `ECOCUPON_MCP_ENABLED=true` en Vercel.

---

## 6. Recorridos comerciales — Coherencia verificada

### Sin Jumpseller (plan Instagram / `pro`)
- Acceso: `instagram=true`, `jumpseller=false`
- Funciones disponibles: crear cupón, fotografía propia, QR, Creative (modo demo/AI)
- Límite: `couponsPerMonth` según plan
- Rutas: `/dashboard/crear`, `/dashboard/mis-cupones`, `/integraciones` (Instagram)

### Con Jumpseller (plan Jumpseller / `business`)
- Acceso: `instagram=true`, `jumpseller=true`
- Funciones adicionales: catálogo, `link_jumpseller_product` via MCP, sincronización
- Guard: `assertProviderPlan` bloquea Jumpseller en plan `free` y `pro`

### Plan Agencia
- Estado: definido en `plans.ts` como `agencia`; precio `$59.900` en `/precios`
- Funcionalidad: igual a Business + capacidades futuras
- Venta: solo por WhatsApp (`href: "https://wa.me/56979540471?…"`)
- No hay botón de suscripción Flow para Agencia (correcto)

### Creative
- Modo demo: activo, sin costo, composición local desde foto del comercio
- Modo AI: requiere `CREATIVE_PROVIDER_URL` + `CREATIVE_PROVIDER_KEY` en Vercel
- GPT Image 2: conservado como modelo en `ai-background/route.ts`

---

## 7. Flow Sandbox — Estado y credenciales

### Credenciales en `.env.local` (desarrollo)
```
FLOW_API_KEY=4E95FB12-7D90-4610-A807-415BL99AF62B
FLOW_SECRET_KEY=ee620529a04a285ce7e5b7b11bc3b4cf3ed5bfbf
FLOW_ENV: (no definido → producción)
```

**⚠ Atención:** Las claves en `.env.local` apuntan a producción por defecto
(no se ha definido `FLOW_ENV=sandbox`). Las pruebas E2E de pagos tienen un
guard `assertNoProduccion()` que aborta si detectan el proyecto Supabase de
producción, pero el guard no verifica si Flow está en sandbox o producción.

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

Ninguno de estos secretos debe tocar el proyecto de producción de Supabase ni
las claves de producción de Flow.

**Bloqueo:** Requiere que Pedro cree/configure un proyecto Supabase de staging
y solicite credenciales Sandbox a Flow.

---

## 8. Coherencia pricing / onboarding / permisos

| Item | Código | UI | Estado |
|---|---|---|---|
| Instagram mensual | `9900` CLP (corregido) | `$9.900/mes` | ✅ |
| Instagram anual | `80000` CLP | `$80.000/año` | ✅ |
| Jumpseller mensual | `29900` CLP | `$29.900/mes` | ✅ |
| Agencia | `$59.900` hardcoded en UI | No tiene suscripción Flow | ✅ |
| Free: sin oferta pública | `plans.ts` documenta estado interno | No visible en `/precios` | ✅ |
| Trial período libre | `trialDaysLeft()` | Texto coherente en `/precios` | ✅ |
| MCP disponible en todos los planes | `readEffectivePlan` en cada herramienta | — | ✅ |
| Jumpseller bloqueado en plan free/pro | `assertProviderPlan` | — | ✅ |

---

## 9. PR candidato para producción

**Rama:** `design/commercial-onboarding`  
**Commits sobre main:** 40  
**Archivos modificados:** 97  
**Cambios netos:** +5767 / -1141  

El PR no ha sido fusionado a `main` ni desplegado en producción.

### Checklist previo al merge
- [x] TypeScript sin errores
- [x] Lint sin errores
- [x] Build de producción exitoso
- [x] 7 pruebas negativas de seguridad
- [x] 8 pruebas Creative (render + QR)
- [x] 6 pruebas Creative render local
- [x] 5 pruebas Publora connection
- [x] MCP scope RC1
- [x] PR #16 integrado
- [x] Precio default Instagram corregido (9000→9900)
- [ ] Supabase OAuth Server habilitado en Dashboard
- [ ] `ECOCUPON_MCP_ENABLED=true` configurado en Vercel producción
- [ ] `CREATIVE_PROVIDER_KEY` y `CREATIVE_PROVIDER_URL` configurados (si se activa AI)
- [ ] Certificación OAuth desde ChatGPT (externo)
- [ ] Flow Sandbox certificado (requiere staging Supabase + credenciales Sandbox)
- [ ] Autorización explícita de Pedro para merge a main y deploy

---

## 10. Requisitos pendientes del complemento ChatGPT

Basado en la estructura actual del proyecto:

| Requisito | Estado |
|---|---|
| `/.well-known/openai-apps-challenge` publicado | ✅ Implementado |
| `/.well-known/oauth-protected-resource` (RFC 9728) | ✅ Implementado |
| `/.well-known/oauth-authorization-server` (RFC 8414) | ✅ Redirige a Supabase |
| Pantalla de consentimiento OAuth propia | ✅ `/oauth/consent` |
| Bearer token validado en cada request MCP | ✅ Via `validateSupabaseJwtClaims` |
| `WWW-Authenticate: Bearer resource_metadata=…` en 401 | ✅ En `/api/mcp/coupons` |
| Privacidad y términos publicados | ✅ `/privacidad` |
| URL del plugin registrada en platform.openai.com | ⬜ Acción de Pedro |
| Revisión editorial de OpenAI aprobada | ⬜ Proceso externo |

---

## Resumen de bloqueos externos

| Bloqueo | Responsable | Urgente para deploy |
|---|---|---|
| Habilitar Supabase OAuth Server | Pedro (Dashboard Supabase) | Sí |
| `ECOCUPON_MCP_ENABLED=true` en Vercel | Pedro | Sí |
| Registrar plugin en platform.openai.com | Pedro | Para certificación ChatGPT |
| Crear proyecto Supabase staging | Pedro | Para Flow Sandbox |
| Credenciales Flow Sandbox | Pedro (solicitar a Flow) | Para certificación pagos |
| Separar `CREATIVE_PROVIDER_KEY` si se activa AI | Pedro | Solo si activa modo AI |
