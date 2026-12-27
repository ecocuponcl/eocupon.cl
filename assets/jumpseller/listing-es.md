# Ficha de Ecocupon para Jumpseller

## Nombre

Ecocupon

## Precio de la app

Gratuita (CLP $0). La app de Jumpseller no cobra por instalarse. Los planes y límites de la cuenta de Ecocupon se informan por separado en https://www.ecocupon.cl/precios.

## Descripción corta

Vincula productos de tu tienda Jumpseller con promociones de Ecocupon. Importa el catálogo y sus variantes para crear cupones que puedes compartir por WhatsApp mediante un enlace o un código QR.

## Descripción

Conecta tu tienda Jumpseller con Ecocupon para preparar promociones a partir de tus productos.

- Importa productos y variantes de la tienda, incluidos SKU, precio, existencias y fotografía cuando esté disponible en la tienda.
- Elige un producto desde el panel de Ecocupon y asócialo a un cupón existente.
- Define en Ecocupon el descuento, las condiciones, la vigencia y los canjes.
- Comparte la promoción por su enlace o QR; la publicación automatizada no forma parte del alcance de lanzamiento.
- Desconecta la tienda desde Ecocupon; la desconexión elimina la copia sincronizada y las credenciales guardadas allí.

La app no modifica productos ni aplica automáticamente descuentos en el checkout de Jumpseller. Jumpseller mantiene el catálogo, SKU, precios, variantes, existencias y pedidos. Ecocupon mantiene los cupones y sus reglas.

Instalar la app de Jumpseller no tiene coste. Para conectar y sincronizar el catálogo necesitas un plan Ecommerce o Agencia compatible en EcoCupon.cl. Consulta las condiciones y precios vigentes en https://www.ecocupon.cl/precios. No existe un plan Gratis comercial. El periodo de prueba y las capacidades disponibles se informan en el sitio antes de contratar.

## Precios de EcoCupon (referencia para el listing)

Los precios en Flow son con IVA incluido (boleta electrónica):
- Plan Emprendedor: $9.000/mes o $80.000/año (acceso MCP incluido)
- Plan Ecommerce: $29.900/mes (incluye sincronización de catálogo Jumpseller)
- Plan Agencia: $59.900/mes (referencia, contratación por WhatsApp)

## Requisitos pendientes para publicar en Partners

1. **Video de demostración real** — grabar instalación, sincronización del catálogo (con fotografía visible) y asociación de un producto a un cupón. Incluir la desconexión. Duración sugerida: 2-3 minutos. No reutilizar `public/tutorial/eco-mcp.mp4`.
2. **Tienda de prueba** — verificar disponibilidad de la tienda de desarrollo en el portal de Partners de Jumpseller. Habilitar la instalación solo para 4timerepuestos.cl en el piloto inicial.
3. **URL de desinstalación** — confirmar que `https://www.ecocupon.cl/api/connect/jumpseller/uninstall` responde correctamente con firma.
4. **Scopes** — solicitar: `read_store`, `read_products`, `read_hooks`, `write_hooks`. No solicitar `write_products`, `read_orders` ni `write_orders`.
5. **Verificación IVA** — el plan Ecommerce ($29.900/mes IVA incluido) debe estar creado en Flow antes de la publicación.
6. **Certificación de sync** — verificar que `expand=images` recupera fotografía del Motul 7100 u otro producto sin imagen de variante. Documentar la URL del producto, la URL de la imagen recuperada y el id del cupón generado.

## Sitio y soporte

- Sitio: https://www.ecocupon.cl
- Soporte: ecocupon.cl@gmail.com · WhatsApp +56 9 7954 0471
- Privacidad: https://www.ecocupon.cl/privacidad
- Condiciones: https://www.ecocupon.cl/condiciones

## Video

Pendiente de grabar una demostración real de instalación, sincronización del catálogo y asociación de un producto a un cupón. No reutilizar `public/tutorial/eco-mcp.mp4`: es una guía de MCP, no de Jumpseller.
