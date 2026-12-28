# 09 — Validación del paquete del complemento ChatGPT

ZIP generado: `docs/runbooks/rc1/ecocupon-plugin.zip` (5 entradas: plugin.json,
mcp.json, assets/icon.png, assets/icon-dark.png).

## Herramientas vigentes (8 — actualizado RC1 consolidación)

| Herramienta | Plan mínimo | Descripción |
| --- | --- | --- |
| `get_account` | free | Identidad, plan, cupos, integraciones, mismatch |
| `list_coupons` | Emprendedor | Lista con visibilidad, métricas, producto vinculado, URLs |
| `get_coupon` | Emprendedor | Consulta individual por UUID o código |
| `get_coupon_metrics` | Emprendedor | Vistas, compartidos, canjes |
| `get_creative_assets` | Emprendedor | Imagen, QR, enlace, texto comercial, ready_to_share |
| `create_coupon` | Emprendedor | Crea cupón; business_name default desde perfil |
| `link_jumpseller_product` | Ecommerce | Vincula cupón a producto del catálogo |
| `list_catalog` | Ecommerce | Catálogo con total_count, global_with_image, paginación |

## Requisitos oficiales contrastados

| Requisito | Estado en el paquete |
| --- | --- |
| Nombre/categoría/país | EcoCupon · business · CL (`extensions.com.openai`) |
| OAuth | `mcp.json` → server `https://www.ecocupon.cl/api/mcp/coupons` con `auth.type=oauth`, URLs de Supabase Auth, `client.mode=dcr`, scopes base `openid email offline_access` |
| 5 casos positivos | `get_account`, `list_coupons`, `get_coupon`, `create_coupon`, `get_creative_assets` |
| 3 casos negativos | plan insuficiente (Emprendedor → list_catalog); `link_jumpseller_product` sin Ecommerce; revocación → 401 sin datos |
| Datos de demostración | cuentas `demo-emprendedor@ecocupon.cl` / `demo-ecommerce@ecocupon.cl` (`03-demo-accounts.md`); contraseñas solo para el titular |
| Descripción sin promesas | sin «IA», sin catálogo prometido en la descripción corta; generación/publicidad no anunciada desde chat |
| Video | guión en `docs/runbooks/video-openai-walkthrough.md`; **grabación pendiente por el titular** |

## Validaciones ejecutadas

- `plugin.json` parsea como JSON; 8 herramientas registradas y verificadas en producción.
- ZIP construido sin rutas absolutas ni `.DS_Store`.
- Ambigüedad de firmas `mcp_oauth_read_v1` resuelta (migración 20261227230000):
  firma de 3 parámetros eliminada, solo existe la de 4 con defaults compatibles.
- Gate de plan en `mcp_oauth_catalog_v1` aplicado en SQL (no solo en handler):
  Emprendedor recibe `insufficient_privilege` si llama la RPC directamente.
- Visibilidad de cupones aplicada en web: drafts reciben `noindex`, sin JSON-LD,
  con banner de borrador visible para el dueño.

## Pendiente externo

Grabación del video (5 positivos + 3 negativos con las cuentas demo) y envío
al portal; confirmar si el portal exige verificación de dominio adicional al
`/.well-known/oauth-protected-resource` existente.

## Materiales Jumpseller Partners

Ver `10-jumpseller-partners-2251.md` actualizado: el listing de la app y los
scopes cubren las 8 herramientas vigentes. La app Partners lee el catálogo
(`read_products`) y escribe hooks (`write_hooks`) para sync automático.
