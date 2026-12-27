# Complemento ChatGPT — Requisitos de lanzamiento

Última revisión: 27 de diciembre de 2026.
Estado: en preparación. **El complemento NO está publicado en el directorio de ChatGPT.**

---

## Estado técnico actual (certificado en esta iteración)

| Elemento | Estado | Evidencia |
|----------|--------|-----------|
| Servidor MCP `/api/mcp/coupons` | ✅ Operativo | Responde JSON-RPC 2.0 con tools/list |
| OAuth PKCE con DCR | ✅ Implementado | `plugin-package/mcp.json` + Supabase Auth |
| Herramientas `get_account`, `list_coupons`, `get_coupon_metrics`, `create_coupon` | ✅ Probadas | Tests E2E sandbox |
| `link_jumpseller_product`, `list_catalog` | ✅ Implementadas | Requieren plan Ecommerce |
| Aislamiento RLS: B no ve cupones de A | ✅ Certificado | Test local con 2 tokens reales |
| `mcp_oauth_read_v1` requiere consent activo | ✅ Certificado | Migración 20261227103000 + local |
| Token inválido → 401 | ✅ Certificado | Test local |
| Precios con IVA en Flow: $9.000 / $80.000 | ✅ Verificado | Portal de producción Flow |
| Plan efectivo: business > trial (no degradación) | ✅ Corregido | 12 tests unitarios pasan |
| "Crear publicidad" como denominación comercial | ✅ Actualizado | UI + MCP + docs |

---

## Requisitos bloqueantes para submitir a revisión

### R1 — Video walkthrough de pantalla real ❌ BLOQUEANTE

El portal de OpenAI requiere una grabación de pantalla real. No sirve una animación.

**Guión completo:** `docs/runbooks/video-openai-walkthrough.md`

**Flujo mínimo:**
1. Instalar en ChatGPT → autorizar OAuth con cuenta real de EcoCupon
2. `Muéstrame mi cuenta` → `get_account` devuelve plan + límites + integraciones
3. `Lista mis cupones` → `list_coupons` devuelve cupones del comercio autenticado
4. `Crea un cupón de 20% para [nombre]` → `create_coupon` devuelve ID + enlace verificable
5. Abrir `https://www.ecocupon.cl/cupon/{id}` y confirmar que el cupón existe
6. Negativo: plan free → error claro con sugerencia de `/precios`
7. Negativo: `link_jumpseller_product` con Emprendedor → error "requiere Ecommerce"
8. Negativo: revocar sesión OAuth → siguiente llamada devuelve 401 sin datos

**Pipeline de edición:** `docs/runbooks/video-openai-walkthrough.md` (sección FFmpeg)

---

### R2 — Plan Ecommerce en Flow producción ❌ BLOQUEANTE

El plan `ecocupon-jumpseller-mensual` a $29.900 no existe en la cuenta de producción de Flow.
Se crea automáticamente al primer intento de suscripción (vía `ensurePlan`), pero debe
existir antes de hacer demos o enviar a revisión.

**Acción:** el titular debe confirmar creación del plan en el portal de producción,
o permitir que un comercio de prueba inicie el flujo de suscripción Ecommerce.

---

### R3 — Prueba OAuth real punta a punta con DCR ❌ BLOQUEANTE

Certificación pendiente con cliente OAuth registrado dinámicamente (no con sesión directa):

1. ChatGPT registra un `oauth_client_id` vía DCR en Supabase Auth
2. El comercio autoriza → se genera `access_token` con scopes `openid email offline_access`
3. ChatGPT llama `get_account` con ese token
4. Verificar que el resultado coincide con la cuenta del comercio autenticado
5. Revocar el token en Supabase Auth
6. Verificar que la siguiente llamada devuelve 401

**Diferencia con lo ya certificado:** los tests locales usaron JWT de sesión directa
(email/password), no DCR. El flujo OAuth de ChatGPT usa DCR que genera un `client_id`
distinto. Este flujo no se ha probado de punta a punta con ChatGPT real.

---

### R4 — Política de privacidad: cobertura OAuth 🟡 VERIFICAR

`https://www.ecocupon.cl/privacidad` debe describir explícitamente:
- Qué datos se acceden via OAuth: plan, cupones, métricas (solo los del comercio autenticado)
- Almacenamiento de tokens: Supabase Auth, servidor, nunca en el cliente MCP
- Vía de eliminación: contacto en ecocupon.cl@gmail.com
- Que no se comparten datos con terceros fuera del comercio autenticado

**Acción:** revisar el texto de `/privacidad` y agregar sección "Acceso mediante asistentes externos".

---

### R5 — Verificación de dominio en portal OpenAI 🟡 VERIFICAR

El portal puede requerir verificación de propiedad del dominio `ecocupon.cl`.
El endpoint `https://www.ecocupon.cl/.well-known/oauth-protected-resource` ya existe.
Verificar si OpenAI acepta esto o requiere un DNS TXT o archivo adicional.

---

## Lo que NO bloquea el envío

- **Video publicitario (P1):** no expuesto en MCP, fuera de RC1
- **Publicación automática en Instagram:** no implementada en MCP
- **Plan Agencia:** se activa manualmente, el MCP usa el `plan_type` guardado
- **Crear publicidad / Creative:** solo desde el dashboard, no desde MCP

---

## Matriz Jumpseller Partners App 2251

| Elemento | Estado | Notas |
|----------|--------|-------|
| Código de app: `ecocupon-connect` | ✅ Listo | URL apertura: `/integraciones` |
| Callback OAuth: `/api/connect/jumpseller/callback` | ✅ Implementado | Firma de state verificada |
| Desinstalación: `/api/connect/jumpseller/uninstall` | ✅ Implementado | Elimina account + productos |
| Scopes solicitados | ✅ Correcto | `read_store read_products read_hooks write_hooks` |
| Hooks de producto | ✅ Implementados | 4 eventos: created/updated/deleted/stock |
| `expand=images` en sync | ✅ Corregido | Caso Motul certificado (12 tests) |
| description y permalink en sync | ✅ Verificado | Tests unitarios pasan |
| Separación foto de catálogo / creatividad | ✅ Implementado | `lib/product-prep.ts` |
| Plan gate: solo Ecommerce/Agencia puede conectar | ✅ Verificado | E2E spec devuelve 403 con pro |
| Tienda de prueba disponible en Partners | ❌ Verificar | Necesario para demo de revisión |
| Video de instalación + sync + cupón | ❌ Pendiente | Separado del video de ChatGPT |
| Ficha en castellano | ✅ Actualizada | `assets/jumpseller/listing-es.md` |

---

## Criterio de lanzamiento RC1

> RC1 está listo cuando un comercio puede conectar su cuenta, el asistente reconoce su
> plan, prepara una campaña válida, usa el mecanismo de canje correspondiente, y puede
> comprobar los resultados **sin acceder a datos de otro comercio**.

**Checklist técnico:**
- [x] Pagos: importe $9.000 / $80.000 coincide con Flow producción
- [x] Pagos: callback no degrada plan superior pagado
- [x] OAuth: aislamiento RLS certificado con 2 comercios reales (Supabase local)
- [x] OAuth: token inválido → 401
- [x] Jumpseller: sync recupera foto, descripción y URL (caso Motul)
- [x] Planes diferenciados: Emprendedor / Ecommerce / Agencia en web + MCP
- [x] "Crear publicidad" como denominación comercial (no "Creative" en UI pública)
- [ ] Video walkthrough real grabado
- [ ] Plan Ecommerce creado en Flow producción
- [ ] OAuth DCR punta a punta con ChatGPT real
- [ ] Privacidad: sección de asistentes externos
