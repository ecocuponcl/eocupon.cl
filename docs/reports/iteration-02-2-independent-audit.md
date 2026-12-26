# Iteración 02.2 — Auditoría independiente, cierre de preflight y coherencia comercial

Fecha: 2026-12-26 (Chile). Rama `design/commercial-onboarding`, PR #14. No merge a main, no cambios SQL ni despliegue de producción, no consumo de APIs generativas.

## Evidencia independiente

| Control | Resultado |
|---|---|
| Supabase ecobase (consulta SQL, solo lectura) | Confirmadas firmas de 6 y 7 argumentos de reserve_creative sin DEFAULT, implementación y permisos service_role-only; versiones 20261226110000, 120000, 130000, 140000 registradas |
| Preview pre-auditoría | READY para efe7b9a; navegación real en alias de rama: portada rediseñada, precios $9.000 / $29.900 / $59.900 + IVA, dashboard redirige a login sin sesión. No se inició sesión en producción. |
| CI histórico 51983844883 + 51994903460 | verify: éxito real lint, tipos, build, render, QR; E2E y E2E-pagos: **NO EJECUTADOS**, sus pasos aparecen skipped. |
| CI con corrección, run 51996078170 | verify success (lint, tipos, build, render y QR). E2E y pagos fallan explícitamente en preflight; **no se ejecutaron** porque falta configuración. |
| PNG | Inspeccionados visualmente 1:1, 4:5, 9:16 publicables y borrador cuadrado; figura geométrica de fixture, tipografía densa y especialmente story con bandas blancas extensas. QR y dimensiones respaldados por CI; calidad comercial y foto real no demostradas. |
| Notebook Kaggle | La URL `https://www.kaggle.com/code/smarteros/wan2-2-ti2v-5b-kaggle-p100` devolvió HTTP 404 en el navegador; puede estar privado o no publicado. Notebook versionado preservado. Sin GPU real ejecutada. |
| MCP | El servidor stdio local tiene 14 tools según su test; el endpoint HTTP /api/mcp/coupons define 7: get_account, list_coupons, get_coupon_metrics, create_coupon, publish_to_instagram, link_jumpseller_product, list_catalog. Generación de creativos remota desde ChatGPT no acreditada; no confundir con stdio ni con aprobación oficial. |

CI: https://github.com/ecocuponcl/eocupon.cl/actions/runs/51996078170

PNG: [artefactos de iteración 02](iteration-02-assets/).

## Cambios ya subidos

- `e712e2b`: CI para PR interno/main falla explícitamente antes de conectar si faltan credenciales de staging, bloquea URL de la base de producción conocida, agrega login-sin-fuga, preserva código de salida y reportes Playwright en éxito/fallo cuando corran. Forks sin acceso a secretos omiten los jobs privados. Validación local: YAML, bash -n, 6 escenarios preflight simulados (ausente, prueba, producción, ambas suites). Nuevo run confirma verify PASS y preflight bloqueado.
- `f0b2d98`: worker valida motor/FFmpeg y exige confirmación HTTP del heartbeat antes de tomar jobs. Espera acotada y resultado exitoso/fallido según el job; compilación Python y pruebas de preflight/heartbeat/exit code con mocks PASS. No acredita Wan2GP, FFmpeg real ni subida real.
- `8dac7ed`: celda Kaggle exige staging confirmado y secretos aislados; bloquea dominios y referencia de producción conocidos, no descarga código de rama mutable, no permite inserción SQL directa, procesa máximo un job. Compilación y 6 casos del guard con valores ficticios PASS. El operador debe verificar el aislamiento real del despliegue; la comprobación de host no lo garantiza por sí sola.
- Reportes anteriores y runbooks corregidos para que no induzcan a usar credenciales/DB de producción ni confundan skip con PASS.
- `1573a62` y `8d21603`: copia comercial honesta: métricas de cupón (no atribución por canal aún), WhatsApp como enlace, uso de imágenes externas y costo independiente, canales externos como material aportado (no sincronización directa), Agencia sujeto a panel real y complemento oficial de ChatGPT en preparación. Precios sin cambios. Nuevo build/preview pendiente de confirmación al escribir este reporte.

## Qué falta antes del lanzamiento (tarea concreta para la siguiente iteración)

1. **Staging E2E obligatorio:** usar Supabase local desechable en CI si es viable; alternativamente un proyecto de staging inequívocamente aislado y autorizado. No reutilizar sin verificar el segundo proyecto existente ni crear uno de pago sin autorización. Aplicar migraciones completas, cargar únicamente fixtures, configurar STAGING_* con usuario de prueba y Flow Sandbox; generar informes Playwright con conteo de ejecutadas/pasadas/omitidas, contemplando pruebas autenticadas de creación de promociones, canje y dos tenants. Si hay skip necesario, documentar el motivo; no contabilizarlo como aprobado.
2. **Creative comercial:** probar dos recorridos con fotos de producto/servicio reales o autorizadas (sin logos de terceros no autorizados); Jumpseller incluye nombre, descripción, imagen original de catálogo, precio, vigencia, condiciones, URL de producto y destino tienda; manual incluye foto, descripción, marca, oferta, vigencia y QR de canje en EcoCupon. Mejorar tipografía, reencuadre y espacios blancos, generar 1:1/4:5/9:16 desde el renderer real, decodificar QR del archivo final, revisión visual, pruebas de enlace y canje. Sin depender de IA pagada, sin fake. Documentar URL de producto y QR realmente usados. Confirmar si el dashboard ofrece las mismas rutas.
3. **Planes y canales:** $9.000 Instagram, $29.900 Jumpseller, $59.900 Agencia + IVA. Agencia aún tiene agencyWorkspace=false: no venderla como habilitada. Revisar coherencia de effectivePlan (trial vigente retorna pro antes del plan pagado) y del estado remoto MCP que limita Instagram a pro/business y Jumpseller a business pese a permisos de Agencia; contrastar SQL y UI con tests antes de modificar. Validar prueba de Jumpseller: CTA de prueba no visible en el preview inspeccionado. Mercado Libre/Falabella/Google y otros: contenido aportado por el comercio o por sus propios asistentes, sin prometer sincronización nativa.
4. **Instagram:** publicar una pieza de prueba consentida mediante la conexión de test; comprobar estado real de publicación, errores y reintentos, no usar cuenta real sin autorización.
5. **ChatGPT y MCP:** separar validación stdio de HTTP OAuth. Verificar discovery, 401/WWW-Authenticate, autorización/consentimiento, segregación, herramientas realmente expuestas. Probar conexión y un flujo completo con cliente remoto de prueba, sin inventar aprobación de plataforma ni ofrecer el complemento como contratado. Herramientas de creación/importación/contenido y recursos UI se diseñan según las capacidades de cada cliente.
6. **Generación pagada (opcional, no bloquea composición):** una sola imagen en entorno aislado con credencial autorizada; medir costo de uso real, tamaño, calidad, latencia y manejo de error. Mantener deshabilitado hasta aprobar. No usar demo para acreditar este resultado.
7. **Kaggle (opcional):** primero conseguir acceso al notebook privado o confirmar URL válida, ejecutar Wan2GP de forma autónoma con una imagen ficticia y guardar MP4 local; medir parámetros y costo/tiempo reales. Solo después conectar a staging, nunca a producción. No depender de una cuota gratuita ni prometer video comercial.
8. `git pull --ff-only` en la misma rama antes de trabajar, validar árbol local, ejecutar lint/typecheck/build, smoke público y E2E real, push y reporte con SHA/CI/preview específicos. No merge hasta aprobar criterios. No ampliar alcance a nuevas integraciones nativas.

**Decisión de lanzamiento:** no merge hasta completar los recorridos centrales y obtener evidencia real de staging. Video y generación de pago pueden permanecer apagados sin bloquear el producto base.
