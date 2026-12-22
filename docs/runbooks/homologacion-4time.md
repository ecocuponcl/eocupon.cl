# Homologación de 4Time Repuestos

## Acta de aceptación del 22 de diciembre de 2026

**Aceptación local aprobada. Homologación alojada y operación comercial pendientes.** Base recuperada `44caac2`, precios `e7974cd` y candidato ensayado `147c515`. Los 15 commits previos se conservan. La restricción de escritura de la conexión GitHub no impidió trabajar sobre la copia del Mac. No hubo push, despliegue ni cambios en bases alojadas.

[Resultados y huellas de las seis migraciones](evidencia-4time.txt). Las pruebas se ejecutaron sobre una copia sin archivos de entorno. Se cotejaron los archivos de código y pruebas de ambos commits con los de esa copia.

| Área | Evidencia en este candidato | Condición para aceptar en staging |
| --- | --- | --- |
| Calidad | Build con TypeScript y 53 páginas, ESLint sin advertencias, aplicación 31/31, cliente MCP 2/2, modelo comercial 53/53 y controles de planes 23/23. | Repetir con configuración de ensayo. |
| Base | Docker reconstruyó la versión 35. Las 93 firmas coincidieron con la referencia. El diagnóstico histórico corrió sin contratos reales. Pasaron las seis migraciones restantes y las pruebas SQL y HTTP. | Identificar staging, comprobar permisos y respaldo y autorizar allí la actualización. |
| Connect | Dos usuarios reales de GoTrue local con sesión. Jumpseller e Instagram simulados. Se validaron estado OAuth, expiración, rechazo de repetición, variantes, enlace, firma y deduplicación de eventos, JPEG, publicación, alcance, visita, reclamación, canje, doble canje y desconexión. | Repetir con tienda y canales de ensayo. |
| Agente | Cliente OAuth local con PKCE S256 y consentimiento por la ruta de la aplicación. Se rechazó la llamada sin audiencia del recurso. Tras registrar cliente y comercio en el emisor de ensayo, GoTrue renovó el token con la audiencia MCP. Se ejecutaron las seis herramientas privadas por HTTP. | Confirmar emisor, audiencia, consentimiento y renovación con Codex y Kiro. |
| Resultado comercial | El agente creó un cupón, repitió la solicitud sin duplicarlo, vinculó un producto y publicó en Instagram simulado. Se comprobaron filas de vínculo y medio. Las métricas del mismo cupón pasaron de cero a un canje. El comercio B no pudo editar, canjear ni revocar por A. La repetición del canje devolvió 409. | Verificar el destino externo y la medición con dos dispositivos. |
| Revocación | Tras revocar en la aplicación, el mismo token perdió lectura y creación. No quedó un cupón nuevo. Tras revocar también en GoTrue, el intento de renovación devolvió 400 y `refresh_token_not_found`. | Verificar por separado ambos mecanismos en el emisor alojado. |
| Creative, Publora y correo | Se probaron contratos con respuestas simuladas y consultas locales. Publora usa la ruta de Integraciones. El MCP privado no incluye una herramienta Publora. | Comprobar descarga remota de Creative, programación, publicación, bajas y entregas en destinos aprobados. |
| Precios y pagos | Se recuperó el modelo de neto más IVA del catálogo versionado. Se probaron totales, contratos previos y conciliación local. Playwright omitió los nueve casos de Flow. | Habilitar Sandbox y callbacks aislados. Validar los nueve casos y la entrega real del callback. |

### Límites de acceso

La referencia de producción vinculada es `ecobase` con 35 versiones. `ecocupon-cl` registra 29 y tiene funciones ajenas a la reconstrucción local. Ninguno se identificó como staging. No aplicar las seis versiones sobre la base de 29 asumiendo equivalencia. En Vercel no se encontraron entornos personalizados y las tres variables Flow registradas corresponden a producción. No se encontraron los secretos E2E en local, GitHub Actions del repositorio o Preview. La evidencia de [noviembre](flow-sandbox.md) corresponde a otro contrato y otra versión.

### Revisión de seguridad

Los avisos corresponden a `ecocupon-cl` y se revisaron en modo de lectura. La diferencia entre proyectos impide trasladar automáticamente los permisos de uno al otro.

| Aviso del asesor | Evaluación y resolución |
| --- | --- |
| 15 tablas con RLS sin políticas | El uso por servidor es intencional para credenciales, eventos, Creative, pagos, códigos y leads. No crear políticas abiertas. Comprobar privilegios y consumidores de cada tabla del alojamiento. El candidato restringe la lectura directa de datos privados. |
| Tres funciones con ruta de búsqueda mutable | `touch_updated_at`, `coupon_issues_immutable` y `redemptions_append_only` no aparecen en la reconstrucción versionada. Revisar definiciones, propietarios y dependencias allí antes de fijar su ruta. |
| Seis tablas visibles en GraphQL por cada rol | Visibilidad del esquema no demuestra lectura de filas. Los cupones públicos son intencionales. La migración 41 pendiente retira los permisos anónimos en perfiles, instancias y canjes y limita los leads al servidor. Se probaron permisos SQL. Falta verificar GraphQL alojado. |
| Una función privilegiada para anónimos y ocho para autenticados | Prioridad alta en la base de 29 versiones. Revisar `user_exists` para ambos roles y `create_merchant_with_owner`, ajena al candidato. El candidato deniega `user_exists` y `check_instance_redeemable` a ambos roles. Conserva contadores y tres operaciones autenticadas del panel con controles. Ninguna función pública de tipo SECURITY DEFINER quedó ejecutable por anónimos en Docker. |
| Contraseñas filtradas | El asesor indica protección desactivada. Verificar disponibilidad y habilitación en Auth con autorización del propietario. No se cambiaron configuraciones. |

La emisión con audiencia usa [un hook exclusivo de pruebas](../../tests/connect/audience.sql) y un registro explícito de cliente y comercio. Sin esa configuración, GoTrue local no emitió la audiencia exigida. No copiar el hook al servicio alojado. Definir allí la vinculación de cliente, recurso y comercio y repetir la prueba. Se usaron los scopes de identidad `email offline_access`. La prueba no cubre un ID token OpenID ni la pantalla de consentimiento en navegador. Ver [documentación de Supabase sobre personalización del token](https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook).

### Reproducción del ensayo integrado

Usar una copia limpia del candidato, Node 26, Docker y los lockfiles del proyecto. El proceso de ensayo rechaza archivos de entorno. Dejar libres los puertos 3307 y 33391. Los servicios usan credenciales temporales y dos puertos HTTP de Docker publicados en loopback. El proceso de Next recibe una lista cerrada de variables y el simulador intercepta peticiones a proveedores.

```sh
pnpm install --frozen-lockfile
npm --prefix mcp ci
pnpm exec eslint . --max-warnings=0
pnpm test
npm --prefix mcp test
node scripts/test-commercial-model.mjs
node scripts/test-plan-gates.mjs
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:33391 NEXT_PUBLIC_SUPABASE_ANON_KEY=fixture \
NEXT_PUBLIC_SITE_URL=http://localhost:3307 ECOCUPON_MCP_ENABLED=true pnpm build
PILOT_LOCAL=1 bash tests/database.sh
```

El resultado válido requiere salida cero del script y todos los controles de la evidencia. Los contenedores se eliminan al terminar. Sin `PILOT_LOCAL=1` el script ejecuta el tramo de base y aislamiento sin iniciar Next.

## Procedimiento pendiente en staging

Cada ejecución debe identificar commit, entorno aislado, responsable, hora de Chile, resultado esperado y observado e identificadores de prueba. No registrar correos, tokens, firmas, secretos ni direcciones completas de piezas compartidas.

## Preparación del esquema

Se consultaron únicamente el historial y los catálogos del proyecto Supabase vinculado. Hay 35 versiones hasta `20261221093000`. Los prefijos repetidos en algunos nombres antiguos no cambian las versiones. Una reconstrucción de esas 35 produjo los mismos 93 grupos que el alojamiento. La consulta `scripts/qa/schema.sql` compara columnas y valores por omisión, restricciones, índices, políticas, RLS y cuerpos y firmas de funciones públicas. La línea base `scripts/qa/schema-35.txt` usa la salida de psql -XqAt. Comparar con la misma ruta de búsqueda y ordenación. Una divergencia exige identificar la definición antes de aplicar SQL. Esta comparación no cubre ACL completas, triggers instalados, configuración de Auth, Storage, datos ni código desplegado.

1. En staging aislado, comprobar el proyecto y respaldo restaurable. Comparar historial y firmas. Revisar también grants de funciones, tablas y secuencias para anon, authenticated y service_role, y políticas de objetos. No ejecutar la línea base sobre la base ya actualizada como si todavía tuviera 35 migraciones.
2. Antes de cambiar contratos, ejecutar `scripts/qa/flow-historico.sql` en copia autorizada. Clasificar suscripciones con cliente ausente, ID repetido, plan implícito, periodo incompatible o pago sin orden. Los grupos se pueden superponer. No se han consultado datos comerciales reales.
3. Aplicar por orden las seis versiones `20261222000100` a `20261222000600` de facturación, reclamaciones, Connect, agentes, entregas y panel. Coordinar el cambio de las rutas y el corte de escrituras directas. Detener escrituras durante la transición. Repetir en una copia anonimizada con antigüedad real antes de habilitar tráfico. La última migración requiere que el rol sea propietario de las funciones y pueda crear el esquema interno. No exponerlo en la Data API.
4. En caso de divergencia, detener el corte, conservar las órdenes y estados pendientes y restaurar la copia de staging junto con la aplicación compatible. No borrar cobros ni reintentar publicaciones para probar la recuperación.

## Facturación

- Confirmar [precios e IVA](precios-iva.md). Comparar cada contrato con la ficha original en Flow, cliente, plan remoto, periodo, moneda, monto y última factura. Los contratos anteriores sin intención siguen usando el precio configurado y el plan nulo histórico se interpreta como Pro. Para cambios de precio, mantener el identificador anterior y preparar instantáneas verificadas antes de rotar la configuración. No inferir el plan a partir del monto. Resolver manualmente las excepciones antes de habilitar renovaciones.
- Usar credenciales de sandbox y `FLOW_ENV=sandbox` en un entorno separado. La app rechaza valores ausentes o diferentes de sandbox y production. Verificar dominio, URL de retorno, URL del callback registrada en cada plan y que el sitio aislado reciba los avisos. No usar llaves reales. El primer cobro de prueba puede ser inmediato.
- Desde una cuenta nueva con RUT de prueba contratar Instagram mensual y desde otra Jumpseller mensual. Probar anual por API si se ofrecerá. Archivar el ID de intención y comprobar que el registro de tarjeta por sí solo no otorga derechos. Probar rechazo y abandono. Confirmar en [Flow](https://developers.flow.cl/en/api) que la factura pagada, su pago anidado y payment/getStatus coinciden.
- Para cada orden verificar una fila aplicada, contrato y vencimiento iguales a la factura interpretada en Santiago. Reenviar el aviso, entregar uno anterior y provocar fallo transaccional solo en pruebas. Debe conservarse el último periodo pagado. Comparar la cola antes y después del reintento. Si hay estado creating o review, conciliar el identificador externo con Flow antes de crear otra suscripción. Contratos o importes desconocidos se revisan manualmente.
- Renovar una vez y cancelar desde el panel del proveedor. Verificar conservación de lo pagado, ausencia de cargo posterior y retorno al plan correspondiente al vencer. Comprobar resuscripción. El producto no ofrece un botón propio de cancelación. Aprobar frecuencia y alertas de conciliación. La tarea actual es diaria y procesa hasta cinco órdenes identificadas por ronda.

## Prueba comercial

| Paso | Evidencia mínima y criterio de aceptación |
| --- | --- |
| Comercio | Registrar dos usuarios de staging A y B. A representa 4Time. Antes de otorgar acceso comprobar que B no lee, edita ni canjea los datos privados de A, y repetir a la inversa por la aplicación y la Data API. |
| Jumpseller | En una tienda de prueba verificar OAuth, estado y correspondencia entre autorización e identidad. Comparar al menos 101 productos, una variante sin SKU, stock cero, ilimitado, imágenes y precio. Cambiar uno y retirar otro. Interrumpir la segunda página y verificar que no se borra catálogo por una descarga parcial. |
| Promoción | Seleccionar SKU y variante, registrar precio y condiciones aprobadas, crear cupón público vigente y vincularlo en Integraciones. Comprobar el QR desde otro dispositivo. El descuento se aplica en el comercio y no se descuenta automáticamente en el checkout de Jumpseller. |
| Creative | Usar una foto con permiso, preparar y guardar los tres formatos, comprobar QR y condiciones. Copiar el enlace público de la pieza elegida. Debe fallar si fue revocado, caducó, pertenece a B o cambió la oferta. Mantenerlo activo hasta que termine la descarga remota. Wan2.2 y Kaggle permanecen externos. |
| Publora | Consultar canales de la conexión existente sin reconectar redes. Confirmar con el comercio el ID de destino y revisar el medio. En Integraciones seleccionar el cupón y el canal. Pegar el enlace Creative o dejar vacío para la imagen estándar. El botón de aprobación envía la programación a dos minutos. Detenerse antes del botón salvo autorización separada para un destino de ensayo. |
| Resultado | En un destino aislado autorizado, cotejar el ID de grupo, estado programado y publicado, y comprobar la imagen en destino. Ejecutar Verificar y volver a consultar canales. Si falta confirmación dejar en review, comprobar en Publora y no repetir el envío. Las vistas y compartidos no crean otra versión de la oferta. |
| Instagram directo | Probar por separado permisos, expiración, reautorización, publicación y lectura de alcance en cuenta de ensayo. Una respuesta ambigua pasa a revisión. No publicar dos veces la misma oferta por rutas diferentes. |
| Cliente | Abrir el enlace con canal publora, reclamar sin consentimiento y luego con consentimiento en otra instancia. Validar QR individual, reintento de la misma clave, límite por instancia y tope global. Probar seis canjes simultáneos en el último cupo y esperar exactamente uno. |
| Email | Verificar contacto, consentimiento fechado, evento único y retirada en lista de ensayo. Comprobar baja, rebote y queja en EmailOctopus, y estado de suscripción en Omnisend. Una aceptación de API no prueba entrega. Las bajas de leads no se propagan automáticamente entre proveedores. No activar campañas sin validar supresión. |
| Métricas | Conciliar visita, reclamación, instancia y canje con sus IDs. Comparar panel con filas autorizadas. Separar enlace con canal, QR y acceso directo. Los contadores de vistas y compartidos son indicativos. Un canje no demuestra una venta ni existe atribución de ingresos verificada. |

## Agentes

Descubrir el recurso privado y emisor en staging con Codex y Kiro. Probar autorización con PKCE, consentimiento solo lectura, expiración, renovación, revocación en Mi cuenta y en el emisor. El token debe pertenecer al emisor y usuario, incluir client_id y audiencia específica del recurso. Si solo incluye authenticated, mantener el acceso cerrado. Los [scopes de identidad de Supabase](https://supabase.com/docs/guides/auth/oauth-server/token-security) no conceden permisos de negocio. Verificar por separado read, draft, link, publish, creative, generate y share. Repetir con B, quitar el permiso y repetir con el token anterior. Comprobar que la herramienta pública solo lista cupones públicos y que la privada no ejecuta ninguna escritura rechazada. agent_actions acredita decisiones de autorización, no el resultado del proveedor.

## Antecedentes de la primera revisión, anteriores al ensayo integrado

Usar el procedimiento de [cierre local](cierre-local.md) sin secretos. La prueba actual de base requiere Docker con las imágenes fijadas en `tests/database.sh`. Los contenedores comparten únicamente loopback. Incluye GoTrue, PostgREST y PostgreSQL, dos sesiones de usuario con rotación y cierre, JWT de prueba con permisos de comercio y agente, y consulta de la pieza por comercio. Storage aporta el esquema mínimo, sin transferencia de objetos. El cierre de sesión probado impide renovar, sin presumir invalidación inmediata de cada JWT de acceso. Las pruebas HTTP de Next para proveedores y autorización MCP sustituyen las respuestas externas en memoria.

## Evidencia histórica de f41b1ad

Candidato local: `f41b1ad` más el cierre documental de esta revisión. Punto de partida `a69fa93`. Permanecen doce commits locales por delante de `origin/main`; no hubo push. `.mcp.json` sigue modificado desde antes, con SHA-1 `df914b5e35808d3fc94c582e7a56a201cd30b00b`. No se incorporó al commit.

- `tsc --noEmit --incremental false` y `eslint . --max-warnings=0` terminaron correctamente.
- El build Next 16.4.5 compiló en copia temporal, sin archivos de entorno, con URLs y claves ficticias. TypeScript y 53 páginas estáticas completaron. No es un deploy.
- `tests/database.sh` aplicó desde cero las 41 migraciones versionadas y SQL de aceptación con PostgreSQL, Storage, GoTrue y PostgREST aislados. Las dos altas HTTP probaron lectura privada propia, denegación cruzada, JWT expirado, rechazo de RPCs de panel con token delegado, rotación y cierre de sesión. La suite ejercitó pagos y renovación, rollback, llaves duplicadas, dos comercios, calendarios chilenos y seis reclamaciones y canjes simultáneos. También probó que la versión de una oferta cambie al editarla y permanezca al sumar vistas o compartidos.
- Las rutas y clientes de Flow, Jumpseller, Publora, Instagram, Omnisend y EmailOctopus se probaron mediante respuestas simuladas. La baja EmailOctopus, los eventos de consentimiento y la llamada ambigua a Publora quedaron cubiertos. MCP privado se llamó por HTTP con autorizaciones de lectura y escrituras denegadas y revocación aplicada en la siguiente llamada. El cliente MCP local tiene pruebas con servidor HTTP local.
- La compilación y pruebas no autentican con Flow, Jumpseller, Meta, Publora, Omnisend, EmailOctopus, Supabase OAuth ni cuentas Codex/Kiro de comercio. La comprobación de esquema alojado comparó la base reconstruida a la migración 35 con 93 grupos de funciones, columnas, índices, restricciones, políticas y RLS. El archivo `scripts/qa/flow-historico.sql` está preparado para que el propietario lo ejecute en una copia autorizada. No se leyó historial de pagos ni se alteró la base alojada.
- Los registros de dependencias de producción no reportaron vulnerabilidades conocidas al cierre anterior (`pnpm audit --prod` y `npm --prefix mcp audit --omit=dev`). Este indicador depende del estado del registro y no cubre secretos, dependencias opcionales ni seguridad operativa.

## Decisiones y bloqueo de producción

El catálogo local suma el IVA una vez y muestra el total. Mantener bloqueadas las ventas hasta verificar los importes en Flow y el comprobante correspondiente. Los contratos antiguos deben diagnosticarse con el SQL incluido y conciliarse con Flow antes de un cambio de precios o reactivación automática. La frecuencia diaria y el lote de cinco pagos requieren un SLA y alertas del propietario.

Las pruebas Playwright de acceso sin sesión previas pasan en build aislado. El recorrido con cuentas reales de 4Time y clientes requiere el entorno E2E aislado documentado en `staging-e2e.md`. No se verificó en el proveedor que el enlace Creative alojado sea aceptado como medio remoto de Publora ni que la cuenta de destino publique con éxito. La conexión Publora de cada comercio y los límites de su plan requieren homologación. Las bajas entre EmailOctopus y Omnisend son independientes.

Antes del piloto, el propietario debe provisionar un proyecto Supabase de staging con Auth/OAuth Server y Storage, un sitio aislado, cuentas y comercios de prueba, llaves sandbox de Flow y URLs de callback de sandbox, tienda de prueba 4Time o equivalente, acceso a los canales ya conectados de Publora, cuentas de ensayo Meta e Instagram, listas de prueba Omnisend y EmailOctopus, cliente Codex/Kiro de prueba, servicio Creative no demo y alertas del cron. Puede autorizar por separado la publicación en el canal de ensayo después de revisar texto, pieza, cuenta y horario. No usar una conexión real de 4Time durante la prueba de publicación.

No ejecutar primero `supabase db push` sobre producción. El propietario debe revisar el diff de staging, respaldo y plan de reversión. La estructura alojada consultada se queda en la migración 35. Las seis migraciones nuevas aún no se han aplicado en ningún entorno alojado.
