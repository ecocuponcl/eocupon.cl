# 06 — Preparación comercial de productos: completo e incompleto

Fuente de estados: `lib/product-prep.ts` (`buildProductPrepState`,
`prepStateSummary`), consumido por web y por la herramienta MCP `list_catalog`
(campos `prep_photo_source`, `prep_photo_available`, `prep_ad_status`,
`prep_limitations`). No inventa imágenes, descripciones, códigos ni precios.

## Casos certificados con datos reales (4Time Repuestos)

### Producto incompleto — Motul 7100 (SKU 3374650247304)

- URL canónica válida: `https://4timerepuestos.cl/aceite-motor-motul-4t-7100-10w40`
  (HTTP 200; el HTML público muestra solo el logo de portada como imagen).
- Storefront MCP: `images: []`, `variants: []`, `description: null`;
  SKU/precio (21500)/stock/URL/compra presentes
  (`evidence/storefront-mcp-motul.json`).
- Estado de preparación resultante: `photo_source="none"`,
  `ad_creative_status="needs_photo"`, limitaciones explícitas: subir fotografía
  antes de preparar la pieza publicitaria; el QR apunta al cupón EcoCupon.
- La recuperación de la fotografía depende de que la tienda suba la imagen del
  producto (o del sync OAuth Admin); EcoCupon no la fabrica.

### Producto completo — Cilindro Bicimoto Boji JH70

- `evidence/storefront-mcp-completo.json`: imágenes (1), descripción con texto
  real, permalink/URL, precio, stock. Estado: `photo_source` disponible vía
  catálogo o Storefront; `ad_creative_status` pasa a "pending" hasta generar la
  pieza y "ready" con la imagen del cupón.

## Mecanismo de canje por plan

- **Emprendedor:** activación y canje íntegramente en EcoCupon.cl (QR/enlace →
  cupón → validador del panel).
- **Ecommerce:** igual canje EcoCupon, con el cupón **vinculado** a un producto
  real (`link_jumpseller_product`) y el enlace de la tienda como destino
  posterior; no se altera checkout, precio ni stock.
- **Agencia:** gestión autorizada multi-comercio (activación manual, sin cobro
  automático); mismo canje por comercio gestionado.

## Nota sobre la promoción HOLA4TIME

La tienda anuncia el código HOLA4TIME para primera compra. **No certificado** en
checkout por EcoCupon: queda fuera del alcance (promoción propia de la tienda,
no un cupón EcoCupon). No se modificó el producto ni ningún cupón de 4Time.
