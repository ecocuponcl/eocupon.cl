# Plan y verificación de estabilidad de EcoCupón

## Decisiones

La app web, el QR y el MCP público viven en el mismo producto. No se amplían los permisos del MCP público ni se cambia publicidad, precios, condiciones o infraestructura. La auditoría anterior detectó una copia local con cambios no publicados: esta rama parte de `main` y no interviene esa copia.

| Orden | Trabajo | Criterio de aceptación |
| --- | --- | --- |
| P0 | Pagos de Flow | Un fallo al actualizar el plan no deja un pago nuevo marcado como aplicado. Un reintento no duplica el asiento ni acorta la vigencia. |
| P0 | Canjes | El límite es por campaña. Entre instancias simultáneas, solo una consume el último canje. La verificación no escribe. |
| P1 | Vigencia y períodos | Web y MCP comparten la consulta de campañas públicas vigentes. El validador usa semanas ISO y días/meses de Santiago, respetando canjes históricos. |
| P1 | Verificación de release | Revisar la rama, aplicar migraciones en staging y probar el comercio de prueba y Flow Sandbox. |
| P1 | Creative | Revisar trabajos pendientes con el proveedor antes de reintentar. Evitar cobro duplicado; planificar reintentos solo cuando el estado del proveedor sea concluyente. |
| P2 | Base para otros SaaS | Separar organizaciones, roles, cuotas y facturación; recién después habilitar BYOAI y MCP remoto autenticado con permisos por comercio. |

## Pruebas repetibles

La regresión aislada crea y destruye una instancia nueva de PostgreSQL en 127.0.0.1; no consume credenciales de la app. Ejecutar como usuario normal, con Node 22.18+:

```bash
deps=$(mktemp -d)
npm install --prefix "$deps" --ignore-scripts --no-audit --no-fund embedded-postgres@19.0.0-beta.20
ECO_TEST_DEPS_DIR="$deps" node --test scripts/test/stability.mjs
```

Comprobar tipos y lint de la app, y verificar la compilación con configuración de staging o valores de prueba locales. El runner SQL usa un esquema reducido: no sustituye el conjunto de migraciones de Supabase ni el E2E con Flow Sandbox.

## Orden de salida a staging

1. Comparar la rama con la copia de Antigravity sin usar `reset --hard`. Guardar o respaldar los cambios locales por separado.
2. Tomar una copia recuperable de staging y aplicar `0027` y `0028`. Las migraciones son aditivas excepto el retiro del permiso de INSERT directo a canjes autenticados. La ruta antigua usa service role y no depende de ese permiso.
3. Desplegar una vista previa conectada solo a Supabase staging y Flow Sandbox. Probar dos instancias paralelas para una campaña con tope de uno, un cliente sin permisos y un cupón vencido; verificar GET y POST.
4. Simular pago confirmado, reentrega y falla en el cambio de plan. Conciliar órdenes existentes con `applied_at IS NULL`; ese valor distingue un pago no reconciliado **o** un asiento anterior a la migración, no necesariamente un problema. Antes de cambiar el contrato de montos, verificar en Sandbox el vínculo con el ID de factura, el monto exacto y el período que devuelve Flow.
5. Probar el MCP desde un cliente externo: inicialización, listado de herramientas y consulta pública. El retorno del navegador a `/integraciones` es intencional y no verifica el intercambio MCP.
6. Revisar resultados antes de promover. Si se revierte solo el código a la ruta anterior, la corrección del límite global queda suspendida; evitar seguir registrando canjes sobre una campaña con tope hasta restaurar el handler nuevo. No revertir migraciones con borrado de datos.

Fuera de alcance de este cambio: migraciones de producción, cobros reales, despliegue, nuevas credenciales, mover carpetas locales y activar reintentos automáticos de Creative sin conciliación.
