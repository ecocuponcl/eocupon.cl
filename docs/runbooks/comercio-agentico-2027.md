# EcoCupon · Comercio agéntico y fidelización 2027

## Alcance de esta iteración
La web prioriza ChatGPT para descubrir oportunidades, crear campañas y preparar publicidad. Solo comunica las herramientas existentes. Se conserva compatibilidad MCP y preferencias almacenadas; Claude y Gemini dejan de ser opciones comerciales principales. La tarjeta de premios, QR, APK/TWA y Wallet corresponden al trabajo independiente de Kiro. No cambiar la ficha, el ZIP, ni el contrato del plugin actualmente enviado a revisión.

## Responsabilidades
- **ChatGPT:** interacción y recomendaciones. Consulta cuenta, catálogo, cupos y métricas autorizadas; confirmación antes de acciones que consuman cupo o modifican datos.
- **EcoCupon:** promoción, identidad, creatividad, distribución autorizada, QR, canje, tarjeta y métricas propias. No inventa precios, stock o reglas.
- **Jumpseller:** catálogo, inventario, descuento real, clientes, recuperación de carritos, checkout y ventas pagadas. Para software de terceros, usar REST API OAuth autorizada; MCP Admin es la conexión del asistente con su propia autorización.
- **Wallet y APK:** el cliente guarda su tarjeta sin instalar EcoCupon; el comerciante valida el canje. Wallet muestra estado; el servidor es fuente de verdad.
- **Instagram:** publicación explícitamente autorizada; perfiles profesionales; no anunciar que el complemento puede publicar por MCP si esa herramienta no existe.

## Piloto prioritario 4Time
1. Confirmar tienda y un producto real por ID / variante. La imagen de referencia es guía creativa, no prueba de promoción existente.
2. Comparar reglas de EcoCupon y Jumpseller: código HOLA4TIME (solo si existe), descuento, producto, primera compra, vigencia y límites. No mostrar el descuento como activo si falta la comprobación.
3. Consultar el MCP público de tienda y su identificador de producto; comprobar URLs devueltas por get_product (no fabricar Buy Links). Investigar UCP Catalog and Cart en demo, usando tools/list y el esquema real de create_cart y update_cart; probar soporte del código de descuento mediante el esquema y respuesta reales. WebMCP ofrece aplicación de cupón dentro de sesión del comprador; no equivale a que un QR por sí solo active un carrito remoto. Elegir el método probado más simple; no instalar JavaScript de tienda ni ampliar scopes hasta confirmar necesidad y autorización.
4. QR apunta a EcoCupon para vigencia y atribución. En una promoción Ecommerce confirmada, dirigir al checkout con el producto y código cuando la integración haya sido validada; alternativa honesta: abrir el producto y facilitar copiar el código. Nunca crear órdenes ni autorizar pagos desde un QR. El cliente termina el checkout.
5. En comercio sin tienda, QR/enlace activa una instancia personal. El comercio confirma el canje; solo un canje confirmado acredita sellos. Si la campaña Ecommerce tiene vínculo inválido, mostrar bloqueo; no transformarla silenciosamente en canje físico.
6. Creative: foto real y marca del comercio, logo, código, condiciones y CTA deterministas. Plantilla sin IA por defecto, consumo visible, IA de pago solo confirmada. Formatos 1:1, 4:5, 9:16. No publicar imagen real sin confirmación.

## Ejemplos de skills a desarrollar tras revisión
| Skill | Flujo actual o futuro |
|---|---|
| Oportunidades | Cuenta → catálogo paginado → señales de stock conocido → propuesta. Stock bajo no implica descuento; margen, fecha y rotación necesitan datos reales. |
| Captación | Buscar producto → preparar borrador → verificar código en tienda → crear visual → compartir si autorizado. |
| Recuperación | Preparar mensaje y oferta; usar automatización nativa de pedidos abandonados de Jumpseller con enlace original. No duplicar correo, no enviar a clientes reales en QA. |
| Recompra | Segmentar por última compra con permisos, consentimiento y exclusión de clientes que ya compraron; proponer incentivo. |
| Resultados | Métricas del cupón; compra paga verificada por tienda/pedido idempotente, no equiparar clic o escaneo a una venta. |
| Fidelización | Validación QR → incremento idempotente → sincronizar pase Wallet, sin cobrar ni procesar pagos. |

Los permisos actuales solicitan read_store, read_products, read_hooks, write_hooks. Leer promociones, escribir promociones, consultar pedidos/clientes e instalar JavaScript Apps requiere evaluar permisos específicos y aprobación. No ampliar OAuth ni activar anuncios pagados en esta iteración.

## Tutoriales de aceptación
1. **Crear oferta con ChatGPT** (piloto 4Time): producto, código, propuesta, imagen, confirmación y checkout sin pago.
2. **Recuperar carrito**: configuración nativa, texto preparado y enlace de recuperación demo. No envía a contactos reales.
3. **Instagram**: autorización del comercio, vista previa, confirmación de publicación.
4. **APK + Wallet**: cliente guarda pase y comerciante valida una instancia demo; saldo visible, reintento no suma sello, aislamiento por comercio.
5. **Métricas:** comprobar fuente de cada evento y diferencia entre visitas, canjes y compras.

## Referencias
- https://es.jumpseller.com/support/mcp-server/
- https://es.jumpseller.com/support/storefront-mcp/
- https://jumpseller.com/support/agentic-commerce/
- https://es.jumpseller.com/support/promotions/
- https://es.jumpseller.com/support/abandoned-orders/
- https://es.jumpseller.com/support/automations/
- https://developers.google.com/wallet/retail/loyalty-cards/web
- https://developer.apple.com/wallet/get-started/

Estado: guía operativa y señales comerciales iniciales en UI. Carrito UCP, automatizaciones, ampliación de permisos y Wallet pendientes de prueba real y autorización; no afirmar disponibilidad.
