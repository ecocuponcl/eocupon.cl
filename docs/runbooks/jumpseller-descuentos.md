# Descuentos y cupones en Jumpseller — capacidades y recorrido EcoCupon

Estado: investigación documental con fuentes oficiales (2026-12-28). Ningún
descuento fue creado ni publicado en la tienda real.

## Capacidades oficiales verificadas

Promociones del panel (`jumpseller.co/support/promotions/`):

- Tipos: subtotal, envío, **productos seleccionados**, compra X obtén Y, método de pago.
- Condición **cupones/códigos de descuento**: la promoción se activa al ingresar un código en el pago; una promoción puede tener varios cupones y el panel muestra cuántas veces se usó cada uno.
- Condiciones: requisitos mínimos/máximos (cantidad, subtotal, tope de descuento), límite de unidades con descuento por pedido, restricciones por tipo de cliente, acumulativas vs no acumulativas y orden de aplicación (productos → subtotal → envío).
- Disponibilidad: subtotal en todos los planes; el resto requiere plan Jumpseller Pro o superior. Confirmar el plan vigente de Tienda piloto antes de crear la promoción.
- `Comparar Precio`: alternativa de merca­do (precio tachado) sin cupón; actualizable por importación masiva. No la usamos porque modifica la presentación del precio del catálogo.

Webhooks (`jumpseller.com/support/webhooks/`): eventos Order Pending/Paid/Shipped/Canceled/Updated y Product Created/Updated/Deleted/Stock Update, con POST JSON al destino. Existe verificación de firma (`Jumpseller-Signature`) según integraciones documentadas; validar el formato exacto del payload con un pedido de prueba antes de confiar en él.

## Lo que la API pública NO garantiza hoy

- No encontramos documentación oficial de endpoints para **crear, sincronizar ni validar promociones/cupones** por API (recursos documentados: productos, pedidos, clientes; autenticación por token de la cuenta u OAuth2 para apps). Mientras Jumpseller no confirme esos endpoints, EcoCupon no escribirá descuentos en la tienda.
- Por diseño y por honestidad comercial: el MCP ya declara que `create_coupon` **no crea ni activa códigos en el checkout** de tiendas externas, y el panel advierte que los descuentos se administran en Ecocupon. Ese contrato se mantiene.

## Recorrido alternativo explícito (sin automatizar el checkout)

1. El comercio crea en el panel de Jumpseller una promoción «Productos seleccionados» sobre el producto promocionado, con condición de **cupón**, vigencia y topes, usando **el mismo código del cupón Ecocupon** (por ejemplo `QA-DEMO-CAST-2812`).
2. EcoCupon conserva la campaña (cupón, QR, piezas, métricas de visitas/canjes propios) sin tocar precios del catálogo.
3. Si el comercio quiere conciliar ventas: registrar un webhook Jumpseller → `Order Updated/Paid`, verificar firma, y conciliar por `(order_id, coupon_code)` con idempotencia por `order_id` antes de marcar canjes «confirmados por pedido». Hoy no existe esa tabla ni ese flujo: queda documentado como pendiente, no como funcional.
4. Métricas: visitas y canjes validados en EcoCupon nunca se presentan como pedidos; la atribución por canal QR/enlace sigue pendiente de instrumentar.

## Próximos pasos que requieren al titular

- Confirmar plan Jumpseller de Tienda piloto (Pro o superior) para promociones con cupón.
- Crear manualmente la promoción QA con el código del cupón privado cuando se autorice una prueba de checkout; sin esa autorización no se generan pedidos.


## Actualización: evaluación de sincronización de promociones

La documentación oficial OAuth 2 de Jumpseller ahora enumera `read_promotions` y `write_promotions` (https://jumpseller.com/support/oauth-2/). Esto corrige la conclusión anterior sobre permisos: la sincronización de descuentos merece validación técnica. No se ha verificado aún el contrato de las operaciones concretas de su OpenAPI (https://api.jumpseller.com/swagger.json), ni la disponibilidad para nuestra app, su autorización o el plan de una tienda demo. No ampliar scopes ni actualizar la ficha de revisión automáticamente.

Primera fase: verificar en solo lectura el contrato OpenAPI y permisos en demo; importar promociones existentes, incluyendo código, condiciones, vigencia, producto y límites. Segunda fase (autorizada por separado): creación explícitamente confirmada, idempotente y reconciliada de una promoción de descuento en Jumpseller, sin tocar el precio del producto ni duplicar descuentos. Jumpseller conserva la autoridad sobre su checkout.

Antes de usar pedidos en producción para canjes o puntos, auditar el webhook: el ejemplo oficial https://jumpseller.com/support/webhooks/ muestra `order.id` numérico y `order.coupons`/`order.promotions`, mientras el receptor existente presupone ID string y campos singulares. Verificar evento pagado, atribución tienda/owner, firma específica, moneda, devoluciones y unicidad por tienda + pedido. Nunca acreditar dos sellos por reentregas ni considerar un pedido pendiente como canje. No usar el código del cupón como única evidencia de pertenencia a una tienda.

## Flujo corregido (29-dic-2026)

- Una reserva Creative usa un único fondo IA para los tres formatos. El precio mostrado es referencia del catálogo y no una promesa de total a pagar.
- El comprador de una promoción vigente con producto vinculado y descuento confirmado por el comercio copia el código y visita el producto; la validación final es de Jumpseller. Si el descuento está pendiente, no se ofrece canje presencial ni compra con descuento. La confirmación es manual, no prueba de sincronización.
- Instagram reutiliza la portada Creative guardada, con validación de dueño, cupón, huella y vigencia; preserva la imagen completa al convertirla a JPEG feed. Si hay un descuento de tienda vinculado y pendiente, se rechaza el envío. No se reactivó el botón de publicación mientras la autorización de Meta está bloqueada.
- Prueba de aceptación pendiente: con cuenta demo, comprobar que la promoción de tienda realmente existe, aplicar código en checkout sin pagar, comprobar precio y vigencia y verificar OAuth Instagram antes de intentar una publicación de prueba autorizada.

## Contrato oficial localizado (29-dic-2026)

El OpenAPI completo está publicado por Jumpseller en https://github.com/Jumpseller/api-docs/blob/main/openapi.json. Confirma GET /v1/promotions.json (read_promotions), POST /v1/promotions.json (write_promotions), GET/PUT/DELETE /v1/promotions/{id}.json. La respuesta GET es un array de objetos {promotion:{...}}: coupons[].code/usage_limit/times_used, products[].id, discount_amount_percent, status, enabled, begins_at, expires_at, lasts. El código de descuento se envía en coupons[] al crear una promoción mediante PromotionEdit. La versión light no contiene estos endpoints.

Se añadió consulta explícita de solo lectura desde Mis cupones, sin cambiar estados ni permisos OAuth. Comprueba código exacto, producto, descuento, vigencia y agotamiento del cupón. No garantiza reglas de cliente, acumulación ni total del checkout. Las conexiones instaladas solicitan read_store/read_products/read_hooks/write_hooks; si no tienen read_promotions, la consulta informa el bloqueo. No se amplía el alcance ni se modifica la ficha de la app en revisión. Próximo paso: habilitar read_promotions en una cuenta demo con consentimiento, confirmar respuesta y validar el checkout sin pagar. La creación automática requiere write_promotions, reconciliación idempotente, confirmación expresa y prueba demo.

## Tienda dev y recorrido carrito (29-dic-2026)

Soporte confirmó que marcó la tienda solicitada en modo dev y pidió video de instalación/operación y credenciales de prueba para iniciar revisión. Confirmar acceso a ecocupon-connect-dev (la tienda solicitada), no confundirla con ecocupon-review-demo. La sesión de Google One Tap de accounts.jumpseller.com puede fallar con invalid_client / no registered origin; usar el login habitual del proveedor. No modificar los clientes OAuth de EcoCupon para resolver un origen de Jumpseller sin verificar titularidad.

Jumpseller documenta Buy Links por producto/variante que agregan al carrito (https://es.jumpseller.com/support/direct-buy-links/). La API JavaScript oficial permite aplicar cupones al carrito de la sesión del comprador mediante Jumpseller.addCouponToCart(code, {callback}) (https://jumpseller.com/support/javascript-library/). Este método requiere ejecutarse en la tienda del comercio, no en el dominio de EcoCupon. El API ProductFields no documenta un Buy Link, por lo que no fabricamos URLs ni reutilizamos URLs privadas de checkout. Mantener enlace público del producto + código copiable; fase siguiente: validar Buy Link de la variante y un puente JS de tienda aprobado, sin crear pedidos ni cobrar. No anunciar aplicación automática del descuento antes de probar la respuesta del carrito.

Instagram nativo de Jumpseller sincroniza el catálogo con Meta (https://es.jumpseller.com/support/facebook-and-instagram-app/). EcoCupon puede usar la misma cuenta profesional con consentimiento independiente; no hereda sus tokens ni publica mediante la conexión Jumpseller.
