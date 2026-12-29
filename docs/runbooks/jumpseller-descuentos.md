# Descuentos y cupones en Jumpseller — capacidades y recorrido EcoCupon

Estado: investigación documental con fuentes oficiales (2026-12-28). Ningún
descuento fue creado ni publicado en la tienda real.

## Capacidades oficiales verificadas

Promociones del panel (`jumpseller.co/support/promotions/`):

- Tipos: subtotal, envío, **productos seleccionados**, compra X obtén Y, método de pago.
- Condición **cupones/códigos de descuento**: la promoción se activa al ingresar un código en el pago; una promoción puede tener varios cupones y el panel muestra cuántas veces se usó cada uno.
- Condiciones: requisitos mínimos/máximos (cantidad, subtotal, tope de descuento), límite de unidades con descuento por pedido, restricciones por tipo de cliente, acumulativas vs no acumulativas y orden de aplicación (productos → subtotal → envío).
- Disponibilidad: subtotal en todos los planes; el resto requiere plan Jumpseller Pro o superior. Confirmar el plan vigente de 4Time antes de crear la promoción.
- `Comparar Precio`: alternativa de merca­do (precio tachado) sin cupón; actualizable por importación masiva. No la usamos porque modifica la presentación del precio del catálogo.

Webhooks (`jumpseller.com/support/webhooks/`): eventos Order Pending/Paid/Shipped/Canceled/Updated y Product Created/Updated/Deleted/Stock Update, con POST JSON al destino. Existe verificación de firma (`Jumpseller-Signature`) según integraciones documentadas; validar el formato exacto del payload con un pedido de prueba antes de confiar en él.

## Lo que la API pública NO garantiza hoy

- No encontramos documentación oficial de endpoints para **crear, sincronizar ni validar promociones/cupones** por API (recursos documentados: productos, pedidos, clientes; autenticación por token de la cuenta u OAuth2 para apps). Mientras Jumpseller no confirme esos endpoints, EcoCupon no escribirá descuentos en la tienda.
- Por diseño y por honestidad comercial: el MCP ya declara que `create_coupon` **no crea ni activa códigos en el checkout** de tiendas externas, y el panel advierte que los descuentos se administran en Ecocupon. Ese contrato se mantiene.

## Recorrido alternativo explícito (sin automatizar el checkout)

1. El comercio crea en el panel de Jumpseller una promoción «Productos seleccionados» sobre el producto promocionado, con condición de **cupón**, vigencia y topes, usando **el mismo código del cupón Ecocupon** (por ejemplo `QA4T-CAST-2812`).
2. EcoCupon conserva la campaña (cupón, QR, piezas, métricas de visitas/canjes propios) sin tocar precios del catálogo.
3. Si el comercio quiere conciliar ventas: registrar un webhook Jumpseller → `Order Updated/Paid`, verificar firma, y conciliar por `(order_id, coupon_code)` con idempotencia por `order_id` antes de marcar canjes «confirmados por pedido». Hoy no existe esa tabla ni ese flujo: queda documentado como pendiente, no como funcional.
4. Métricas: visitas y canjes validados en EcoCupon nunca se presentan como pedidos; la atribución por canal QR/enlace sigue pendiente de instrumentar.

## Próximos pasos que requieren al titular

- Confirmar plan Jumpseller de 4Time (Pro o superior) para promociones con cupón.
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
