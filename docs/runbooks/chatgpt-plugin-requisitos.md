# Complemento ChatGPT — Requisitos pendientes de lanzamiento

Fecha de revisión: 27 de diciembre de 2026.
Estado: en preparación; el complemento NO está publicado en el directorio de ChatGPT.

---

## Estado actual

El paquete en `plugin-package/` define el servidor MCP `https://www.ecocupon.cl/api/mcp/coupons`
con OAuth PKCE (DCR) sobre Supabase Auth. Las herramientas `get_account`, `list_coupons`,
`get_coupon_metrics`, `create_coupon`, `link_jumpseller_product` y `list_catalog` están
implementadas y funcionando en el servidor de producción.

La función `mcp_oauth_read_v1` que restringe las lecturas OAuth por scopes y comercio está
en producción (migración `20261227103000`). El aislamiento entre comercios via RLS está
certificado con Supabase local.

---

## Requisitos para submitir a revisión

### 1. Video walkthrough de pantalla real

El portal de OpenAI requiere un video de demostración de la funcionalidad. Debe ser:
- Grabación de pantalla real del complemento funcionando (no animación ni mockup).
- Duración: 2-5 minutos.
- Flujo mínimo a mostrar (5 positivos + 3 negativos):

**Casos positivos:**
1. Instalar el complemento en ChatGPT → autorizar con una cuenta de EcoCupon real.
2. Escribir "Muéstrame mi cuenta" → el asistente llama `get_account` y devuelve plan, límites e integraciones.
3. Escribir "Lista mis cupones" → el asistente llama `list_coupons` con la lista real del comercio.
4. Escribir "Crea un cupón de 20% para [nombre real]" → el asistente llama `create_coupon` y devuelve el ID y el enlace del cupón generado.
5. Abrir `https://www.ecocupon.cl/cupon/{id}` y verificar que el cupón existe con los datos correctos.

**Casos negativos:**
1. Intentar crear un cupón con cuenta sin plan activo → el asistente informa el límite y sugiere `/precios`.
2. Intentar `link_jumpseller_product` con plan Emprendedor → el asistente informa que requiere Ecommerce.
3. Revocar la sesión OAuth en Supabase y volver a llamar → el complemento responde con error de autenticación (no datos del comercio anterior).

**Herramienta de edición:** puede usarse FFmpeg para recortar, añadir títulos y subtítulos. No usar animaciones sintéticas.

### 2. Política de privacidad actualizada

Verificar que `https://www.ecocupon.cl/privacidad` describe:
- Qué datos se leen via OAuth (plan, cupones, métricas).
- Cómo se almacenan los tokens (Supabase Auth, servidor, no en el cliente).
- Vía de eliminación de datos: contacto en ecocupon.cl@gmail.com.
- Que no se comparten datos con terceros fuera de la sesión del comercio.

### 3. Verificación de dominio

El portal de OpenAI puede requerir una verificación DNS o un archivo en `/.well-known/`.
Verificar si el endpoint `https://www.ecocupon.cl/.well-known/oauth-protected-resource`
es suficiente o si se necesita un token adicional.

### 4. Nombre y categoría

- **Nombre:** EcoCupon
- **Descripción corta:** Gestiona cupones, crea promociones y consulta métricas de canjes para tu comercio en Chile.
- **Categoría:** Negocios / Business
- **País:** CL (Chile)

### 5. Verificación de planes (IVA)

Los precios mostrados en el complemento o su landing deben coincidir con Flow:
- Emprendedor: $9.000/mes o $80.000/año
- Ecommerce: $29.900/mes
El complemento no muestra precios directamente; verificar que `get_account` no devuelva importes hardcodeados.

### 6. Prueba OAuth real de punta a punta

Antes de enviar a revisión:
1. Crear una cuenta de prueba en `https://www.ecocupon.cl/auth/registro`.
2. Instalar el complemento en ChatGPT con esa cuenta.
3. Verificar que `get_account` devuelve el plan y los datos correctos de esa cuenta, no los de otra.
4. Verificar que al revocar el token en Supabase Auth, la siguiente llamada al MCP devuelve 401.
5. Documentar el `oauth_client_id` generado por DCR y confirmarlo en Supabase Auth.

### 7. Certificación de aislamiento multicomercio

Usar dos cuentas de prueba separadas (comercio A y comercio B):
1. Comercio A crea un cupón.
2. Comercio B autoriza el complemento.
3. Verificar que `list_coupons` del comercio B no incluye el cupón del comercio A.
4. Documentar el resultado en `docs/reports/`.

---

## Elementos pendientes que bloquean el envío

| Elemento | Estado | Responsable |
|----------|--------|-------------|
| Video walkthrough real | ❌ Pendiente de grabar | Fundador |
| Verificación OAuth real de punta a punta con DCR | 🔵 En preparación | Dev |
| Certificación de aislamiento con dos comercios | 🔵 En preparación | Dev |
| Política de privacidad revisada | 🟡 Verificar cobertura | Fundador |
| Plan Ecommerce ($29.900) creado en Flow | ❌ No existe aún en Flow | Fundador |
| Verificación de dominio en portal OpenAI | ❓ No revisado | Fundador |

---

## Lo que NO bloquea el envío

- Creative (beta interna cerrada): el complemento no expone herramientas de Creative.
- Video publicitario (P1): tampoco expuesto.
- Plan Agencia: no tiene herramientas propias en el complemento; solo diferencia de acceso.
- Publicación automática en Instagram: no implementada en el MCP.

---

## Referencias

- Portal de OpenAI para complementos: https://platform.openai.com/docs/plugins/getting-started
- Docs de MCP para ChatGPT: https://developers.openai.com/api/docs/guides/custom-mcp-server
- Supabase OAuth PKCE: https://supabase.com/docs/guides/auth/oauth-pkce
- Runbook de revisión ChatGPT: `docs/runbooks/rc1-review-final.md`
- Paquete del complemento: `plugin-package/`
