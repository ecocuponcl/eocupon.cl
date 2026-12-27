# 10 — Recorrido de instalación y configuración (Jumpseller Partners, app 2251)

## Datos de la app

- Código/apertura: `ecocupon-connect` abre `https://www.ecocupon.cl/integraciones`
  en pestaña nueva.
- OAuth: authorize → callback
  `https://www.ecocupon.cl/api/connect/jumpseller/callback`; desinstalación →
  `https://www.ecocupon.cl/api/connect/jumpseller/uninstall`.
- Scopes: `read_store read_products read_hooks write_hooks` (sin pedidos ni
  escritura de catálogo).
- Envío de secrets: `JUMPSELLER_CLIENT_ID` / `JUMPSELLER_CLIENT_SECRET`
  (Vercel, ya configurados).

## Recorrido de instalación (guion operativo)

1. **Publicar/visibilidad**: en Partners, dejar la app visible solo para el
   piloto (`4timerepuestos.cl` y la tienda de desarrollo
   `ecocupon-connect-dev`).
2. **Instalación desde la tienda piloto**: Apps → EcoCupon → instalar →
   consentimiento de scopes → retorno a `/integraciones`.
3. **Conexión en EcoCupon**: iniciar sesión con plan Ecommerce/Agencia →
   Integraciones → «Conectar Jumpseller» → OAuth → estado «conectada» con
   nombre de tienda y última sincronización.
4. **Sincronización**: esperar el sync inicial (hooks de producto registrados;
   `expand=images` rellena `image_url`, `description`, `permalink`).
5. **Vinculación**: `/dashboard/crear` con producto del catálogo → crear cupón
   → `link_jumpseller_product` → verificar ficha del cupón con SKU/precio/foto
   y enlace a la ficha de la tienda.
6. **Desinstalación**: desde la tienda → callback de uninstall → EcoCupon
   elimina `connect_accounts`, productos sincronizados y credenciales selladas.

## Verificaciones post-instalación

- `GET /api/connect/status` (autenticado): cuenta Jumpseller conectada y
  `products` no vacío tras el sync.
- Plan gate: un Emprendedor recibe 403 al intentar iniciar OAuth Jumpseller.
- Producto sin foto de variante (tipo Motul) mantiene `image_url` de producto.

## Pendiente externo

Video propio de instalación + sync + vinculación (no reutilizar
`public/tutorial/eco-mcp.mp4`) y confirmación de la tienda de prueba en
Partners; luego publicar la ficha `assets/jumpseller/listing-es.md`.
