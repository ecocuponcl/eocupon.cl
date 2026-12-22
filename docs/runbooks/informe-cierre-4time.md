# EcoCupón y 4Time Repuestos · Cierre del 22 de diciembre de 2026

> Actualización posterior a `44caac2`. Prevalece el [acta de aceptación del candidato 147c515](homologacion-4time.md), con evidencias de OAuth, MCP, IVA y permisos. El contenido siguiente conserva el inventario del cierre anterior.

**Listo para comenzar la homologación en staging. Producción y piloto con clientes siguen pendientes.** La base de esta revisión es `a69fa93`. Los nueve commits anteriores se conservan. El candidato de aplicación es `f41b1ad`, la evidencia de homologación quedó en `3a1df29` y el ajuste final de pruebas y CI en `7ab9b65`. El último commit agrega únicamente este informe.

## Qué se corrigió y cómo se verificó

| Área | Resultado local | Pendiente externo |
| --- | --- | --- |
| Pagos y planes | Entorno Flow explícito, precios comunes y conciliación por contrato, factura y periodo. SQL cubre renovación, duplicados y rollback. | Conciliar históricos, probar callbacks, renovación, rechazo y cancelación en sandbox. |
| Cupones y canjes | Pruebas SQL de calendario chileno, límites e idempotencia con seis solicitudes concurrentes. | Validar QR individual, canje y métricas con dos dispositivos. |
| Aislamiento | GoTrue y PostgREST locales con dos usuarios, denegación cruzada, rotación y cierre. Se restringieron las funciones del panel para sesiones delegadas. | Repetir con Auth, Storage, políticas y roles alojados. El cierre probado impide renovar. El JWT emitido puede seguir vigente. |
| MCP y OAuth | Pruebas de autorización, audiencia, denegación y revocación. | Confirmar emisión, renovación y revocación con Codex y Kiro en staging. |
| Jumpseller | Contratos de catálogo simulados. El descuento se aplica en el comercio. | Probar OAuth, paginación, variantes y stock en tienda de ensayo. |
| Creative, Publora e Instagram | Verificación de propiedad y vigencia de la pieza aprobada. Pruebas locales de enlaces y respuestas simuladas de proveedores. | Validar Storage, generación externa, descarga del medio, destino, identificador, publicación y alcance en cuentas de ensayo. |
| Email | Pruebas con respuestas simuladas de consentimiento y bajas. | Confirmar entrega, rebotes y supresiones. Las bajas no se sincronizan entre proveedores. |
| Migraciones | Se agregó la versión 41 para proteger el panel. Docker aplicó las 41 desde cero. La lectura del catálogo alojado coincidió en los 93 grupos comparados hasta la versión 35. | Revisar permisos, triggers, Auth y Storage. Ensayar en copia las versiones 36 a 41 de facturación, reclamaciones, Connect, agentes, entregas y panel. |

## Evidencia y límites

La sesión de implementación registró 29 pruebas de aplicación aprobadas, dos del cliente MCP, compilación con 53 páginas estáticas y cuatro casos Playwright sin sesión aprobados. El ensayo local usó PostgreSQL, GoTrue y PostgREST reales en contenedores. Storage solo aportó el esquema. Las auditorías de dependencias de producción del cierre previo no informaron vulnerabilidades conocidas en ese momento.

El ajuste de QA posterior pasó TypeScript, ESLint de los archivos modificados, dos pruebas nuevas con respuestas simuladas y lectura del YAML. Playwright enumeró nueve casos de Flow sin ejecutarlos. La suite ya no intenta cancelar una suscripción previa para preparar el ensayo. Se exige una cuenta nueva. Falta validar el flujo en CI con secretos de ensayo y comprobar los selectores de las pantallas de los proveedores. No se repitió el build porque este ajuste solo afecta pruebas, CI y documentación.

La comprobación alojada se limitó a metadatos de Supabase. No se operaron cuentas comerciales ni se probó de extremo a extremo con proveedores externos. Un canje por sí solo no acredita una venta. No repetir entregas inciertas sin consultar el proveedor. La conciliación diaria de cinco órdenes por ronda requiere acordar plazos y alertas.

## Decisiones y autorizaciones del propietario

1. Habilitar un proyecto y sitio de staging aislados con Auth, OAuth, Storage, respaldo y restauración comprobada. Autorizar la copia anonimizada y la revisión de contratos históricos antes de aplicar las seis migraciones en staging.
2. Confirmar precios finales, IVA y comprobante con contabilidad. Habilitar llaves, planes y callbacks de Flow Sandbox. Definir responsable y plazo de conciliación.
3. Facilitar dos comercios de prueba, tienda Jumpseller, canales de Publora ya conectados, cuenta Meta de ensayo, listas de prueba, clientes OAuth y servicio Creative externo. Mantener Wan2.2 fuera de Vercel.
4. Aprobar por separado cada publicación o envío de prueba con destino, pieza, texto y horario verificados. No usar redes reales de 4Time para ensayar.
5. Revisar la evidencia de [homologación](homologacion-4time.md) y [pagos](staging-e2e.md). Autorizar por separado push, despliegue, migración alojada y apertura comercial solo tras revisar respaldo, reversión y resultados.

## Inventario desde a69fa93

La lista incluye este informe. A indica alta y M modificación. El cambio previo en `.mcp.json` queda fuera.

```text
M	.github/workflows/ci.yml
M	app/.well-known/oauth-protected-resource/route.ts
M	app/cupones/page.tsx
M	app/integraciones/connect.tsx
M	docs/runbooks/cierre-local.md
M	docs/runbooks/flow-sandbox.md
A	docs/runbooks/homologacion-4time.md
M	docs/runbooks/mcp-oauth-activacion.md
M	docs/runbooks/operacion-comercial.md
M	docs/runbooks/precios-iva.md
M	docs/runbooks/staging-e2e.md
M	e2e/pago-helpers.ts
M	e2e/pago-suscripcion.spec.ts
M	lib/agent-access.ts
M	lib/connect/providers.ts
M	lib/connect/service.ts
A	lib/creative/offer.ts
M	lib/creative/renderer.ts
M	lib/creative/service.ts
M	lib/flow-reconciliation.ts
M	lib/flow.ts
M	lib/pricing.ts
M	lib/publora/service.ts
M	lib/seo.ts
A	scripts/qa/flow-historico.sql
A	scripts/qa/schema-35.txt
A	scripts/qa/schema.sql
A	supabase/migrations/20261222000600_dashboard.sql
A	tests/auth-local.mjs
M	tests/commerce.test.mjs
A	tests/connect/email.test.mjs
A	tests/connect/pilot.test.mjs
M	tests/database.sh
A	tests/http-isolation.mjs
M	tests/oauth.test.mjs
A	tests/payment-sandbox.test.mjs
M	tests/register.mjs
M	tests/sql/billing.sql
M	tests/sql/claims.sql
M	tests/sql/connect.sql
M	tests/sql/creative.sql
A	docs/runbooks/informe-cierre-4time.md
```
