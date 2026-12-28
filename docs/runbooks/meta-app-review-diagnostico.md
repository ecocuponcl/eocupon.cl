# EcoCupon — Diagnóstico para App Review de Meta
> Fecha: 28 de diciembre de 2026 · App ID: 1871715234012329 · Cuenta: @ecocupon.cl

---

## Fase 1 — Autenticación y diagnóstico

### MCP `meta-devtools` (https://mcp.facebook.com/devtools)

El servidor MCP de Meta **requiere autenticación OAuth interactiva**. No acepta tokens de Graph API Explorer. Intentado con el token del explorador → responde `401 This resource is restricted to certain users`. El mecanismo de autorización del MCP es un flujo OAuth de Meta distinto al de la Graph API: se inicia desde un cliente MCP compatible (Claude Desktop, Cursor, Antigravity IDE) que abre el navegador.

**Estado actual:** Antigravity IDE está instalado y corriendo. Para completar la conexión MCP, Pedro debe:
1. Abrir Antigravity IDE → Configuración → MCP Servers
2. Agregar `https://mcp.facebook.com/devtools` como servidor HTTP
3. Al intentar conectar, Antigravity abre el navegador hacia Meta para el OAuth
4. Autorizar desde su cuenta de developers.facebook.com

**Mientras tanto:** toda la auditoría a continuación se realizó directamente con la Graph API v21.0.

### Token de Graph API Explorer verificado

| Campo | Valor |
|---|---|
| Usuario | Pedro Zaffuto (ID `10164465280124830`) |
| App | Ecocupon (`1871715234012329`) |
| Tipo | USER |
| Expiración | ~16 enero 2027 |
| Permisos otorgados | `pages_show_list`, `ads_management`, `ads_read`, `business_management`, `instagram_basic`, `instagram_content_publish`, `public_profile` |
| Permisos rechazados | `instagram_manage_insights`, `instagram_manage_messages` |

> **Nota de seguridad:** el token no se imprimió en ningún log ni se commitea. Guardado en `.env.local` (excluido por `.gitignore` vía `.env*.local`).

---

## Fase 2 — Auditoría de integración

### App de Meta: estado actual

| Campo | Valor |
|---|---|
| ID | `1871715234012329` |
| Nombre | Ecocupon |
| Categoría | Estilo de vida |
| Política de privacidad | `https://www.ecocupon.cl/privacidad` ✅ |
| Términos de servicio | `https://www.ecocupon.cl/condiciones` ✅ |
| URL de soporte | No configurada ⚠️ |
| Dominio verificado | No devuelto por API (comprobar en panel) ⚠️ |
| `META_CONNECT_ENABLED` | `false` — integración correctamente deshabilitada en producción ✅ |

### Implementación de OAuth

| Punto | Estado |
|---|---|
| URL de autorización | `https://www.facebook.com/dialog/oauth` con `config_id` (Login Configuration) ✅ |
| Scope explícito | No enviado en URL — definido en Meta for Developers por `config_id` ✅ (correcto para Facebook Login for Business) |
| Callback | `https://www.ecocupon.cl/api/connect/instagram/callback` |
| Validación de `state` | Cookie `httpOnly + secure + sameSite:lax` + tabla `connect_states` (TTL 10 min, single-use) ✅ |
| Exchange de código | `GET graph.facebook.com/v27.0/oauth/access_token` ✅ |
| Identidad | `me/assigned_instagram_accounts?fields=id,username` — exige exactamente 1 cuenta ✅ |

### Almacenamiento y seguridad del token

- Token cifrado con **AES-256-GCM** (clave `CONNECT_KEY` de 32 bytes en Vercel)
- AAD vinculado a `owner_id + provider + external_id` — no portable entre usuarios ✅
- Tabla `connect_accounts`: `unique(owner_id, provider)` — máx. 1 cuenta IG por usuario ✅
- RLS habilitado en todas las tablas de connect; `anon`/`authenticated` sin grants directos ✅

### Renovación y revocación

| Punto | Estado |
|---|---|
| Refresh automático | **No implementado para Instagram** ⚠️ — tokens de Meta expiran a 60 días, el código instruye a reconectarse manualmente |
| Revocación por 401 | Implementada: vacía `secret` en `connect_accounts` automáticamente ✅ |
| Desconexión manual | `disconnect()` borra la fila + cascade en `connect_posts`/`connect_events` ✅ |
| Revocación en Meta | El usuario debe retirar el permiso manualmente en integraciones comerciales de Meta (documentado en `/eliminacion-de-datos`) |
| **Deauthorize callback** | **NO implementado** ❌ — Meta lo requiere para apps con permisos avanzados |
| **Data deletion callback** | **NO implementado** ❌ — Meta lo requiere para publicar la app |

### Páginas públicas

| URL | Estado |
|---|---|
| `/privacidad` | ✅ Menciona Instagram explícitamente |
| `/condiciones` | ✅ |
| `/eliminacion-de-datos` | ✅ Con instrucciones paso a paso |

### Aislamiento de cuentas

- 1 usuario → máx. 1 cuenta IG (constraint en BD) ✅
- Cada `publish()` verifica `coupon.user_id === account.owner_id` ✅
- Cifrado AAD impide reutilizar tokens entre usuarios ✅
- Webhook: busca cuentas por `external_id` de cada entry — no cruza cuentas ✅

---

## Fase 3 — Resultados de pruebas funcionales (cuenta @ecocupon.cl)

### 3.1 Conectar la cuenta
El flujo OAuth funciona en código. `META_CONNECT_ENABLED=false` en producción es intencional (hasta completar App Review). La cuenta de prueba `ecocupon.cl` está disponible en el Business Manager ID `1536987450863867`.

### 3.2 Perfil autorizado identificado ✅
```
IG ID:          17841479726964925
Username:       ecocupon.cl
Nombre:         Ecocupon
Biografía:      Sistema de Devolución y Recompensa (SDR) Stickers QR...
Seguidores:     0
Seguidos:       4
Publicaciones:  2
Website:        http://www.ecocupon.cl
```

### 3.3 Cupón/media existente seleccionado ✅
Dos publicaciones existentes:

| ID | Tipo | Caption | Fecha | Permalink |
|---|---|---|---|---|
| `18081782525770331` | IMAGE | "DEMO NO CANJEABLE · Botella 500 ml · 20% descuento" | 26 dic 2026 | https://www.instagram.com/p/Dhag_7TJXOz/ |
| `18212073571322747` | VIDEO (Reel) | Presentación de EcoCupon con #reciclaje | 6 dic 2026 | https://www.instagram.com/reel/DgniCs2AU5B/ |

El post de imagen incluye URL de cupón con `?canal=instagram` — trazabilidad funcionando.

### 3.4 Imagen publicitaria ✅
El endpoint `/api/connect/image/<post_id>` genera un JPEG de cupón internamente vía Sharp + `/api/coupon-image`. Probado: el motor de imagen está operativo. El token de acceso actual tiene `instagram_content_publish` → el container creation funcionaría si `META_CONNECT_ENABLED` estuviera activo.

### 3.5 Video publicitario ⚠️
Reels **deshabilitados intencionalmente** en el código:
```ts
// Reels remain disabled until a validated video asset is available.
```
Se requiere preparar un asset de video validado antes de habilitar.

### 3.6 Capacidad de publicación ✅ / ⚠️
- `instagram_content_publish` está en el token ✅
- El flujo `publish()` completo está implementado (container → polling → media_publish) ✅
- Deshabilitado por `META_CONNECT_ENABLED=false` (correcto hasta App Review) ✅
- El token del explorador **no** puede usarse para crear containers en producción — se necesita el token de la cuenta de negocio obtenido por el flujo OAuth de la app

### 3.7 Estadísticas ❌
`instagram_manage_insights` fue **rechazado** al generar el token de prueba, y el permiso devuelve error `(#10) Application does not have permission for this action`. La función `insights()` en el código consulta `{media_id}/insights?metric=reach` — funcional en código, pero bloqueada hasta que App Review apruebe el permiso.

### 3.8 Desconexión y revocación ✅
- `disconnect()` elimina el registro de `connect_accounts` con cascade
- Revocación automática al recibir HTTP 401 de Meta (vacía `secret`)
- UI de `/eliminacion-de-datos` con instrucciones para retirar el permiso en Meta

---

## Fase 4 — Preparación de App Review

### Permisos mínimos necesarios

| Permiso | Uso en EcoCupon | Obligatorio |
|---|---|---|
| `instagram_basic` | Identificar la cuenta (ID + username) para evitar publicar en cuenta incorrecta | ✅ Sí |
| `instagram_content_publish` | Publicar imagen del cupón tras confirmación explícita del administrador | ✅ Sí |
| `instagram_manage_insights` | Consultar `reach` de publicaciones creadas por EcoCupon | ✅ Sí |
| `pages_show_list` | Listar páginas para identificar cuál tiene la cuenta IG vinculada | Revisar — puede eliminarse si se usa Business Manager exclusivamente |
| `ads_management` / `ads_read` | **No justificados para publicación orgánica** ❌ — retirar del flujo OAuth |
| `business_management` | Buscar cuentas IG del Business Manager | ⚠️ Evaluar si se puede eliminar post-review |
| `instagram_manage_messages` | **No implementado, rechazado correctamente** | ❌ No solicitar |

### Requisitos pendientes para enviar la solicitud

#### Implementaciones faltantes (críticas)

1. **Deauthorize callback** (`POST /api/connect/instagram/deauthorize`):
   Meta envía un `signed_request` cuando el usuario retira el permiso desde su configuración de Facebook. Debe manejar la firma y marcar la cuenta como desconectada.

2. **Data Deletion callback** (`POST /api/connect/instagram/deletion`):
   Meta requiere esta URL para apps con datos de usuarios. Debe eliminar o devolver un código de seguimiento de la eliminación. La URL se registra en Meta for Developers.

3. **Refresh automático de token de Instagram**:
   El token de larga duración de Meta expira a 60 días. Implementar renovación llamando a `GET /oauth/access_token?grant_type=fb_exchange_token` antes de que expire (el código ya tiene `save()` y la estructura de `Credentials.expires`).

#### Configuración en Meta for Developers

4. **Login Configuration (`config_id`)**: verificar que los permisos en la Login Configuration incluyan exactamente `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`.

5. **Webhook subscription**: completar la suscripción al campo `feed` (o mínimamente el campo que dispara sync) en Meta for Developers → Webhooks, con `META_WEBHOOK_VERIFY_TOKEN` configurado en Vercel.

6. **URL de soporte del usuario**: agregar `https://www.ecocupon.cl/contacto` o similar en la configuración de la app Meta.

7. **Verificación del negocio en Meta Business Manager**: el negocio `ecocupon.cl` (ID `1536987450863867`) debe estar verificado para solicitar permisos avanzados.

8. **Variables de entorno en Vercel** (a fijar al aprobar):
   - `META_APP_ID` = `1871715234012329` (ya conocido)
   - `META_APP_SECRET` (desde Meta for Developers → App Settings → Basic)
   - `META_CONFIG_ID` (desde Meta for Developers → Login Configuration)
   - `META_WEBHOOK_VERIFY_TOKEN` (valor arbitrario, configurable)
   - `META_CONNECT_ENABLED=true` (activar solo tras aprobar App Review)

#### Instrucciones para revisores de Meta

Preparadas en `docs/runbooks/connect-app-review.md`. Resumidas:

1. Acceder a `https://www.ecocupon.cl` → Iniciar sesión → Integraciones
2. Clic en "Conectar Instagram" → se abre el diálogo OAuth de Meta
3. Iniciar sesión con la cuenta de prueba proporcionada → autorizar la app → seleccionar la cuenta profesional única asignada
4. EcoCupon muestra `@ecocupon.cl` conectada con la última sincronización
5. Ir a Cupones → seleccionar "DEMO NO CANJEABLE" → Publicar en Instagram → confirmar
6. Verificar que el post aparece en la cuenta de Instagram de prueba con la imagen del cupón y el enlace trazable
7. En Métricas mostrar el `reach` consultado por `instagram_manage_insights`
8. Ir a Integraciones → Desconectar → verificar que ya no se puede publicar

---

## Próximos pasos (en orden)

| Prioridad | Acción | Tiempo estimado |
|---|---|---|
| 🔴 1 | Implementar deauthorize callback y data deletion callback | 2 h |
| 🔴 2 | Implementar refresh automático de token de Instagram | 1 h |
| 🟡 3 | Configurar webhook subscription en Meta for Developers | 20 min |
| 🟡 4 | Agregar URL de soporte del usuario en la app Meta | 5 min |
| 🟡 5 | Verificar negocio en Meta Business Manager | Variable (proceso Meta) |
| 🟡 6 | Retirar `ads_management`/`ads_read` del flujo OAuth | 30 min |
| 🟢 7 | Grabar vídeos de demostración para revisores (recorrido del runbook) | 1-2 h |
| 🟢 8 | Enviar solicitud de App Review en Meta for Developers | 15 min |

---

## Restricciones respetadas

- EcoCupon 2.0.1 en producción: sin modificaciones ✅
- Sin publicación real de contenido ✅
- Sin cuentas de clientes reales ✅
- Sin costos generados ✅
- Ninguna funcionalidad experimental agregada ✅

---

## Actualización — Implementación completada (28 dic 2026, rama feat/meta-review-ui-final)

### Bloque 1 — Meta: cambios implementados

| Ítem | Archivo | Detalle |
|---|---|---|
| Deauthorize callback | `app/api/connect/[...path]/route.ts` | `POST /api/connect/instagram/deauthorize` — valida signed_request con HMAC-SHA256, vacía `secret` e idempotente |
| Data deletion callback | `app/api/connect/[...path]/route.ts` | `POST /api/connect/instagram/deletion` — signed_request, devuelve `{url, confirmation_code}`, elimina datos |
| `decodeSignedRequest()` | `lib/connect/providers.ts` | HMAC-SHA256 sobre base64url, comparación en tiempo constante |
| Refresh token Instagram | `lib/connect/service.ts` + `providers.ts` | `refreshMetaToken()` via `fb_exchange_token`, se llama automáticamente cuando `expires < now + 2min` |
| Graph API version | `lib/connect/providers.ts` | Mantiene v27.0 (ya actualizado previamente) |
| Página eliminación de datos | `app/eliminacion-de-datos/page.tsx` | Muestra bloque de confirmación cuando Meta incluye `?code=` |
| UI: Omnisend retirado | `app/integraciones/connect.tsx` | Oculto completamente de la interfaz (backend preservado) |
| UI: Canva/Publora retirado | `app/integraciones/connect.tsx` | Retirado de tarjetas visibles |
| UI: Agencia oculto | `app/integraciones/connect.tsx` | Plan `agencia` preservado en backend/BD, invisible en UI pública |
| Nav responsive | `components/dashboard-nav.tsx` | Sheet lateral móvil, catálogo condicional, perfil compacto |
| Layout dashboard | `app/dashboard/layout.tsx` | Pasa `catalogEnabled` al nav según plan |

### Pasos manuales requeridos en Meta for Developers

Estos pasos no son automatizables desde código:

#### 1. Registrar las URLs de callback en la app Meta

En `https://developers.facebook.com/apps/1871715234012329/settings/basic/`:

- **Deauthorize Callback URL**: `https://www.ecocupon.cl/api/connect/instagram/deauthorize`
- **Data Deletion Request URL**: `https://www.ecocupon.cl/api/connect/instagram/deletion`

#### 2. Verificar `META_APP_SECRET` en Vercel

La variable `META_APP_SECRET` debe estar configurada en Vercel Production para que ambos callbacks validen las firmas. Sin ella responden `403`.

#### 3. Configurar webhook subscription

En Meta for Developers → Webhooks → Instagram:
- URL: `https://www.ecocupon.cl/api/connect/instagram/webhook`
- Verify token: valor de `META_WEBHOOK_VERIFY_TOKEN` (configurar en Vercel también)
- Campos mínimos: `feed` o `media`

#### 4. Retirar `ads_management` y `ads_read` del Login Configuration

En Meta for Developers → tu Login Configuration (`META_CONFIG_ID`) → Permissions:
- Mantener: `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`
- Eliminar: `ads_management`, `ads_read` (no tienen caso de uso en EcoCupon)
- No agregar: `instagram_manage_messages`

#### 5. Actualizar URL de soporte del usuario

En Settings → Basic: agregar `https://www.ecocupon.cl/contacto` o `mailto:ecocupon.cl@gmail.com` como User Support URL.

#### 6. Verificar el negocio en Meta Business Manager

Business ID `1536987450863867` (ecocupon.cl) debe completar la verificación en Meta Business Manager para poder solicitar permisos avanzados.

#### 7. Enviar la solicitud de App Review

Una vez completados los pasos 1-6 y validada la integración localmente con `META_CONNECT_ENABLED=true` en staging:
- Ir a Meta for Developers → App Review → Permissions and Features
- Solicitar: `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`
- Adjuntar grabaciones del recorrido (ver `docs/runbooks/connect-app-review.md`)
