# Ecocupon Creative · PRD 2.0.0

**Estado** · Especificación para desarrollo y revisión. Sin despliegue.
**Base local** · ecocuponcl/eocupon.cl · main · 4dddf90 · última migración observada 0022.
**Primera entrega** · P0 web. P1 mide distribución y canjes. P2 habilita agentes.

## 1. Resultado para el comercio

Desde Mis cupones, el dueño convierte una foto de su producto y un descuento existente en tres anuncios listos para descargar o compartir. Puede conservar versiones anteriores y regenerar sin editar la oferta. El cliente llega al flujo de activación habitual.

El indicador principal del piloto será la proporción de comercios que guardan y descargan o comparten una pieza entre quienes iniciaron una generación. Medir también costo por generación completa, fallos y tiempo hasta la vista previa. Registrar descargas y solicitudes de enlace por separado de los envíos efectivos.

### Límites del producto

- El cupón conserva su código, QR funcional, condiciones, vigencia y reglas de canje. Creative nunca escribe en coupons.generated_image_url ni en los contadores, instancias o canjes. La ruta app/cupon/[id]/page.tsx ya consume ese campo para la imagen horizontal.
- Un anuncio puede incluir un QR de navegación a la página pública. Nunca incluir credenciales de canje, códigos individuales ni QR de una instancia. Generar la vista previa no activa cupones.
- Quedan fuera de P0 el envío automático por WhatsApp o correo, la compra de publicidad, la facturación adicional y las herramientas MCP.
- Las dimensiones, límites de archivo, retención y unidad de cuota siguientes son propuestas iniciales configurables. Validar en piloto. El proveedor, precio y cupos por plan requieren decisión comercial antes de habilitar consumo real.

## 2. P0 · Recorrido y aceptación

| ID | Acción | Condición verificable |
|---|---|---|
| C01 | Abrir «Crear publicidad con IA» en app/dashboard/mis-cupones/page.tsx | Solo el propietario ve la acción. El servidor verifica sesión y coupons.user_id incluso para cupones públicos. |
| C02 | Cargar una foto | JPEG, PNG o WebP estático, hasta 10 MiB y 24 MP. Verificar bytes, decodificar, orientar y eliminar metadatos. Un archivo inválido no consume cuota. |
| C03 | Confirmar generación | Mostrar saldo y costo en unidades antes de iniciar. Una generación produce tres formatos con una sola composición base. |
| C04 | Ver producto | Conservar la foto como capa del producto. La IA prepara el fondo sin inventar atributos, textos, precios, marcas ni descuentos. Permitir rechazar la vista previa. |
| C05 | Ver oferta | Servidor lee business_name, title, description, discount_percentage, coupon_code, conditions, expires_campaign_at, redemption_period y logo_url. Aplicar las reglas de publicación vigentes. Solo mostrar el código si es público y reutilizable. |
| C06 | Alternar formatos | PNG de 1080×1080, 1080×1350 y 1080×1920. Producto visible, sin texto cortado. QR legible si corresponde. Si las condiciones no caben, usar «Ver condiciones» y enlace verificable. Bloquear si falta una condición esencial. |
| C07 | Revisar | Mostrar los tres resultados antes de habilitar guardar o descargar. Indicar error recuperable si falta un formato. |
| C08 | Guardar o regenerar | Guardar asocia las tres piezas al cupón, dueño y versión. Regenerar pide nueva confirmación de consumo y preserva la versión anterior. |
| C09 | Distribuir | Descargar el formato elegido después de la vista previa. Para compartir, guardar primero y copiar un enlace revocable a la pieza con CTA al cupón. Probar apertura desde móvil sin sesión. |
| C10 | Controlar consumo | Doble clic, reintento de red y concurrencia no duplican cargos. Sin saldo, no llamar al proveedor. El comercio ve saldo y resultado. |

**Vigencia.** Permitir borradores privados con marca de previsualización. Restringir exportación comercial y enlaces a ofertas públicas y vigentes. Al guardar, descargar o resolver el enlace, releer la oferta y comparar una huella de los campos comerciales y de visibilidad. Excluir vistas y contadores. Si cambia, marcar la pieza desactualizada, bloquear distribución y pedir regeneración. Las imágenes ya descargadas no pueden revocarse.

**Ejemplo de prueba.** Comercio ficticio «Taller Sur», foto de un taladro, 15 % y código público TALLER15. Los tres PNG muestran 15 % y el mismo producto. Si el dueño cambia el descuento a 20 %, el enlace anterior deja de distribuir el anuncio y el cupón muestra 20 %. Un aumento de visitas no invalida la pieza.

## 3. Arquitectura y contratos

La web y el futuro MCP autentican al solicitante y entregan al mismo servicio un contexto verificado. La autorización por recurso, cuota, validación y persistencia viven en lib/creative/service.ts. Ningún adaptador acepta propietario, plan, costo o descuento como autoridad del cliente.

| Módulo propuesto | Responsabilidad |
|---|---|
| app/api/creative/ | Adaptar HTTP, validar sesión, devolver errores y correlación. |
| lib/creative/validation.ts | Archivos, pertenencia, vigencia, huella y reglas de exposición. |
| lib/creative/generator.ts | Interfaz de proveedor, simulador determinista, límites de tiempo e identificador externo. Enviar solo la información visual necesaria. |
| lib/creative/renderer.tsx y templates.ts | Componer fondo, producto, texto, logo y QR con coordenadas por formato. Versionar plantillas y fuentes. |
| lib/creative/repository.ts | Consultas, reserva transaccional, estados y objetos privados. |
| Procesador asíncrono | Reclamar trabajos con bloqueo y vencimiento, persistir la base y reintentar solo los formatos faltantes. Usar un ejecutor compatible con el entorno de despliegue. |

### Contrato HTTP propuesto bajo /api/creative

| Método y ruta | Entrada | Salida esperada |
|---|---|---|
| POST /photos | multipart con couponId y file | 201 photoId privado ligado al propietario y cupón |
| POST /generations | Idempotency-Key, couponId, photoId, templateId | 202 generationId, status, remaining. Repetición equivalente devuelve el mismo trabajo. |
| GET /generations/{id} | Sesión del dueño | Estado, error recuperable y vistas previas temporales por formato |
| POST /generations/{id}/save | Versión revisada | 200 con los tres creativeId. Repetir conserva los mismos identificadores. |
| GET /pieces/{id}/download | Dueño y pieza revisada vigente | PNG con nombre estable y formato |
| POST /pieces/{id}/links | Pieza guardada y canal opcional | 201 URL opaca revocable. Reutilizar enlace activo del mismo canal. |
| DELETE /links/{id} | Dueño | 204, revocación idempotente |
| GET /public/{token} | Token válido | Solo pieza publicada y destino público. Sin original, rutas internas ni datos del propietario. |

Errores comunes · 401 sin sesión, 404 recurso inexistente o ajeno, 409 clave reutilizada con otro contenido u oferta modificada, 413 tamaño, 415 tipo, 422 foto u oferta inválida, 429 cuota, 503 servicio temporalmente indisponible. Entregar código estable y requestId. Evitar información sensible en logs.

## 4. Persistencia y migraciones

Reservar números solo después de actualizar la rama base. Cada migración se revisa por separado, declara dependencias y debe funcionar con la función desactivada. Aplicar en orden sobre una base desechable y otra con datos de prueba preexistentes.

| Propuesta | Cambio aditivo | Control de aceptación |
|---|---|---|
| 20261220045343_creative_assets.sql | Crear creative_photos y bucket privado independiente con políticas de lectura por dueño. Registrar rutas, tipo, tamaño y hash. | Un segundo usuario no lista ni descarga objetos. No reintroducir el bucket eliminado en 0009. |
| 20261220045349_creative_generations.sql | Depende de 0023. Crear creative_generations y coupon_creatives con RLS, índices y restricciones. | Un trabajo tiene como máximo una pieza por formato. Rechazar cruces de propietarios. |
| 20261220045355_creative_usage.sql | Depende de 0024. Crear creative_usage y operaciones atómicas de reserva, confirmación y liberación. | Con una unidad disponible y dos solicitudes distintas solo una reserva prospera. |
| 20261220045358_creative_links.sql | Depende de 0024. Crear enlaces con hash de token, vencimiento y revocación. | El acceso anónimo directo a tablas y bucket sigue denegado. El resolvedor controla vigencia. |
| 0027_creative_attribution.sql | P1, depende de 0026. Eventos y vínculo de atribución a instancias y canjes. | Ningún evento crea canjes ni duplica conversiones. |

**Modelo mínimo**

- creative_photos · id, coupon_id, owner_id, object_path, sha256, mime, bytes, created_at, expires_at.
- creative_generations · id UUID, coupon_id, owner_id, photo_id, idempotency_key, request_hash, offer_hash, version, template_version, status, base_path, provider_request_id, cost_micros, currency, error_code y timestamps. Unicidad por dueño y clave, y por cupón y versión. Asignar versión bajo bloqueo.
- coupon_creatives · id, generation_id, coupon_id, owner_id, photo_id, format, object_path, status, version, created_at, saved_at. Unicidad por generation_id y format. El costo se consulta desde la generación para evitar triplicarlo.
- creative_usage · owner_id, periodo, generation_id único, unidades y estado de reserva. P0 usa el dueño como comercio si se confirma la relación uno a uno. Si un dueño administra varios comercios, exigir un identificador de comercio validado antes del piloto.
- creative_links · id, creative_id, owner_id, token_hash, channel, expires_at, revoked_at. Nunca registrar tokens completos.

Validar relaciones mediante claves compuestas o comprobación transaccional equivalente. Impedir escrituras directas del cliente en estados, cargos y rutas. Guardar originales y resultados fuera de rutas públicas. Limpiar borradores abandonados tras 24 horas solo si no tienen referencias activas. Al eliminar una oferta, revocar enlaces y programar limpieza de objetos sin borrar el registro contable necesario.

## 5. Consumo, errores y reintentos

1. Verificar propietario, foto y oferta. Resolver la clave de idempotencia antes de reservar. Comparar el hash de los parámetros normalizados. El cliente conserva la clave durante los reintentos de la misma intención.
2. En una transacción, bloquear el saldo del período y crear trabajo y reserva. Contar reservas en curso. Sin política configurada, mantener deshabilitado el proveedor real.
3. Procesar en estados queued → generating → rendering → ready. Devolver el identificador sin mantener abierta la solicitud. Reutilizar la imagen base en los tres formatos.
4. Confirmar una unidad al disponer de las tres vistas previas válidas. Guardar, descargar y compartir no vuelven a consumir. Registrar el costo real del proveedor incluso si el comercio no recibe un cargo.
5. En fallo definitivo liberar la reserva una sola vez. Ante respuesta incierta del proveedor pasar a reconciling y consultar el identificador externo antes de reintentar. Sin idempotencia externa ni consulta, exigir revisión manual. Nunca reenviar a ciegas.
6. Limitar solicitudes por comercio y concurrencia del procesador. Registrar latencia, estado, proveedor y costo por generación. Excluir fotos, secretos y contenido personal de la telemetría.

## 6. Plan de implementación para Codex

Crear una rama de integración dev/creative-v2 en un árbol limpio separado desde origin/main actualizado. Conservar intactos los cambios locales existentes. Leer AGENTS.md y la guía local de Next.js correspondiente antes de programar. Confirmar los destinos de despliegue y de Supabase antes de ejecutar migraciones.

| Entrega | Alcance y dependencia | Evidencia para cerrar |
|---|---|---|
| PR 1 · P0 | Interruptor CREATIVE_ENABLED apagado, contratos, simulador y 0023–0024 | Migraciones, aislamiento entre dos cuentas, carga válida e inválida. |
| PR 2 · P0 | 0025, servicio, procesador y composición determinista | Pruebas de concurrencia, reintentos, costo y tres PNG. |
| PR 3 · P0 | Mis cupones, progreso, vista previa, guardado y descarga | Playwright en escritorio y móvil, con errores recuperables. |
| PR 4 · P0 | 0026, enlaces, adaptador real y piloto limitado | Revocación, vigencia, una generación real con presupuesto autorizado y regresión de canje. |
| PR 5 · P1 | 0027 y embudo por canal | Atribución desde enlace hasta canje confirmado. |
| PR 6 · P2 | Adaptador MCP sobre el servicio existente | Paridad de permisos, resultados, cuota e idempotencia con HTTP. |

### Pruebas y despliegue

- Ejecutar pnpm install --frozen-lockfile, pnpm lint, pnpm build y pnpm test:e2e con servicios de prueba. Incorporar pruebas de servicio y SQL al flujo de integración. Documentar el comando elegido en el primer PR.
- Probar clave repetida con igual y distinto payload, saldo agotado, caída después de reservar, error del proveedor, render parcial y recuperación. Contar llamadas externas mediante simulador.
- Comparar dimensiones y capturas con datos fijos, textos largos, tildes y logos transparentes. Decodificar el QR de cada formato y comprobar destino. Revisar manualmente que el producto no cambie.
- Probar usuario anónimo, dueño y tercero. Verificar que el tercero no acceda por ID, ruta de Storage ni enlace revocado. Confirmar que el cupón original y sus instancias no cambien tras generar.
- Desplegar primero en preview con base, bucket y secretos de prueba separados. Si la VM local sigue fallando, usar un entorno aislado de CI. No conectar preview a producción.
- Habilitar solo cuentas piloto tras aprobar P0. Ante fuga de datos, cargo duplicado o discrepancia comercial, apagar el interruptor, detener trabajos nuevos, revocar enlaces afectados y conciliar reservas. Revertir la aplicación conservando tablas y objetos para diagnóstico.
- Para cada PR entregar diff, migraciones, pruebas ejecutadas y pendientes, capturas y procedimiento de reversión. Sin merge automático a main.

## 7. P1 y P2

**P1.** Crear enlaces por canal y registrar aperturas, activaciones y canjes confirmados. Vincular el enlace a la instancia en su activación y atribuir el canje por esa instancia. Contar una vez por redemption_id. Informar canjes por activación atribuida y separar tráfico sin origen. Una descarga o apertura de WhatsApp no acredita envío ni venta.

**P2.** Exponer creative.generate, creative.status, creative.save y creative.share con identidad delegada y permisos mínimos. Reutilizar el mismo servicio y la misma clave de idempotencia entre web y MCP. Probar que un agente no pueda consumir saldo de otro comercio ni publicar una oferta privada.

## Historial

**2.0.0** · Primera especificación versionada de Creative. Separa la pieza de la oferta, establece una generación para tres formatos y organiza el desarrollo en seis entregas. Las rutas y tablas nuevas son propuestas de implementación.
