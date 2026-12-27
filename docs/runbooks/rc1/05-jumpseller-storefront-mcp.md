# 05 — Storefront MCP de Jumpseller

Corrige la conclusión previa: un 404 de `/products.json` **no** demuestra que el
catálogo esté deshabilitado. Jumpseller expone en cada tienda un **MCP público**
en `POST https://<tienda>/api/mcp`, descrito en
`https://jumpseller.com/support/storefront-mcp/` (Streamable HTTP, JSON-RPC 2.0,
sin autenticación, solo lectura, límite 50 req/min por IP).

## Certificación ejecutada contra `4timerepuestos.cl/api/mcp` (8/8)

| Caso | Resultado |
| --- | --- |
| `initialize` | ✅ serverInfo `jumpseller_storefront` |
| `tools/list` | ✅ `get_store_info, list_products, get_product, search_products, list_categories, get_category` (+ `search_policies`) |
| `search_products` "motul" | ✅ resultados reales |
| `get_product` Motul (permalink canónico) | ✅ SKU `3374650247304`, precio 21500, `stock_available:true`, `url` + `add_to_cart_url` + `buy_now_url` |
| `get_store_info` | ✅ `4Time Repuestos`, moneda CLP |

Evidencia cruda: `evidence/storefront-mcp-motul.json` y
`evidence/storefront-mcp-completo.json`.

## Consecuencias para el producto

- Es un **mecanismo complementario** para preparar promociones con datos
  públicos verificables (título, precio, marca, URL canónica, enlace de compra)
  sin necesidad de OAuth Admin: apto para el plan Emprendedor y para canales
  sin tienda conectada.
- **No sustituye** al sync OAuth (`expand=images`): el Storefront devuelve lo
  público (`images: []` para el Motul, `description: null`), mientras el catálogo
  Admin puede traer variantes y fotos internas. La preparación comercial debe
  preferir datos OAuth cuando existan y complementar con el Storefront solo lo
  que este realmente expone — nunca inventar el resto.
- El endpoint público de EcoCupon (`https://www.ecocupon.cl/api/mcp`) es
  distinto y convive sin conflicto: expone `list_public_coupons` y
  `get_onboarding_status` (verificado en producción).
