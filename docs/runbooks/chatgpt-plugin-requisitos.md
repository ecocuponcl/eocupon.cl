# Complemento ChatGPT — Requisitos de lanzamiento

Última revisión: 28 de diciembre de 2026.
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

## Requisitos para enviar a revisión y para lanzamiento comercial

### R1 — Video walkthrough de pantalla real ❌ BLOQUEANTE

El portal de OpenAI requiere una grabación de pantalla real. No sirve una animación.

**Guión completo:** `docs/runbooks/video-openai-walkthrough.md`

**Flujo mínimo:** grabar OAuth, los 5 casos positivos y 3 negativos del
manifiesto exacto de `plugin-package/plugin.json`: identidad, borrador,
consulta y recursos/métricas, catálogo y vinculación confirmada; bloqueo por
plan, aislamiento entre comercios y revocación. Usar cuentas demo y una
tienda demo autorizada. No publicar el borrador ni simular datos inexistentes.
Subir el video real y comprobar que el enlace es accesible al revisor.

**Pipeline de edición:** `docs/runbooks/video-openai-walkthrough.md` (sección FFmpeg)

---

### R2 — Plan Ecommerce en Flow producción: pendiente comercial, separado del expediente ChatGPT

El plan `ecocupon-jumpseller-mensual` a $29.900 no existe en la cuenta de producción de Flow.
Se crea automáticamente al primer intento de suscripción (vía `ensurePlan`), pero debe
verificarse antes de habilitar cobros comerciales. No se ha constatado que sea requisito del formulario de OpenAI; las demos deben tener acceso de prueba legítimo sin cobrar.

**Acción:** el titular debe confirmar creación del plan en el portal de producción,
o permitir que un comercio de prueba inicie el flujo de suscripción Ecommerce.

---

### R3 — OAuth autorizado y escaneado; aceptación comercial pendiente

El portal mostró OAuth autorizado y 8 herramientas escaneadas sin hallazgos el 28-12-2026. Aún falta dejar evidencia de las operaciones comerciales reales mediante el cliente autorizado, incluida la revocación:

1. ChatGPT registra un `oauth_client_id` vía DCR en Supabase Auth
2. El comercio autoriza → se genera `access_token` con scopes `openid email offline_access`
3. ChatGPT llama `get_account` con ese token
4. Verificar que el resultado coincide con la cuenta del comercio autenticado
5. Revocar el token en Supabase Auth
6. Verificar que la siguiente llamada devuelve 401

**Diferencia con lo ya certificado:** los tests locales usaron JWT de sesión directa
(email/password), no DCR. El flujo OAuth de ChatGPT usa DCR que genera un `client_id`
distinto. El escaneo autorizado verifica conexión; no sustituye los casos comerciales de extremo a extremo.

---

### R4 — Política de privacidad: revisión pendiente

La página ya contiene una sección de asistentes externos y un contacto de
privacidad. Aclarar que el cliente OAuth autorizado recibe tokens y datos,
que las copias del asistente se rigen por sus políticas, y verificar operación
real de revocación, eliminación de cuenta y retención de datos, respaldos y
registros. No inventar un periodo de borrado ni prometer eliminación
automática no implementada. El portal mostró una recomendación de retención;
revisar también la categoría antes de enviar.

### R5 — Verificación de dominio: confirmada en el portal

El portal mostró el dominio verificado el 28-12-2026. Conservar la
configuración; no equivale a aprobación del complemento.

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
| `expand=images` en sync | ✅ Corregido | Propagación de fotos de producto padre cubierta por tests; Motul sin fotografía en fuente real |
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
- [x] Jumpseller: propagación de foto/descripción/URL cuando la fuente las entrega; Motul sigue incompleto
- [x] Planes diferenciados: Emprendedor / Ecommerce / Agencia en web + MCP
- [x] "Crear publicidad" como denominación comercial (no "Creative" en UI pública)
- [ ] Video walkthrough real grabado
- [ ] Plan Ecommerce creado en Flow producción
- [ ] OAuth DCR punta a punta con ChatGPT real
- [x] Sección de asistentes externos existe
- [ ] Verificar retención, eliminación y descripción de tokens
- [x] Dominio verificado en portal; OAuth autorizado, 8 herramientas sin hallazgos en escaneo
