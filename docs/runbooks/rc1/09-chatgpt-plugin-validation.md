# 09 — Validación del paquete del complemento ChatGPT

ZIP generado: `docs/runbooks/rc1/ecocupon-plugin.zip` (5 entradas: plugin.json,
mcp.json, assets/icon.png, assets/icon-dark.png).

## Requisitos oficiales contrastados

| Requisito | Estado en el paquete |
| --- | --- |
| Nombre/categoría/país | EcoCupon · business · CL (`extensions.com.openai`) |
| OAuth | `mcp.json` → server `https://www.ecocupon.cl/api/mcp/coupons` con `auth.type=oauth`, URLs de Supabase Auth, `client.mode=dcr`, scopes base `openid email offline_access` |
| 5 casos positivos | presentes (`get_account`, `list_coupons`, `create_coupon`, métricas, catálogo) |
| 3 casos negativos | presentes tras esta iteración: plan insuficiente para crear; `link_jumpseller_product` sin Ecommerce; **revocación → 401 sin datos** (añadido) |
| Datos de demostración | cuentas `demo-emprendedor@ecocupon.cl` / `demo-ecommerce@ecocupon.cl` (`03-demo-accounts.md`); contraseñas solo para el titular |
| Descripción sin promesas | texto actualizado: sin «IA», sin catálogo prometido en la descripción corta; generación/publicidad no anunciada desde chat |
| Video | guión y pipeline en `docs/runbooks/video-openai-walkthrough.md`; **grabación pendiente por el titular** |

## Validaciones ejecutadas

- `plugin.json` parsea como JSON (5 positivos / 3 negativos confirmados).
- ZIP construido sin rutas absolutas ni `.DS_Store`; listado reproducible con
  `unzip -l docs/runbooks/rc1/ecocupon-plugin.zip`.

## Pendiente externo

Grabación del video (5 positivos + 3 negativos con las cuentas demo) y envío
al portal; confirmar si el portal exige verificación de dominio adicional al
`/.well-known/oauth-protected-resource` existente.
