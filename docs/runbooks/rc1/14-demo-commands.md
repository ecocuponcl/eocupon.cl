# 14 — Comandos exactos para las demostraciones

Cuentas: `03-demo-accounts.md` (contraseñas por canal privado). Base: `e998dd0`
+ cierre. Nada de estos comandos cobra ni modifica Flow producción.

## A) Demo Emprendedor — desde ChatGPT (MCP privado)

Preparación una vez:

1. ChatGPT → Settings → Connectors/apps → agregar servidor MCP con URL
   `https://www.ecocupon.cl/api/mcp/coupons` (el ZIP de referencia es
   `ecocupon-plugin.zip`).
2. Autenticar con `demo-emprendedor@ecocupon.cl` y aprobar el consentimiento
   (scopes `openid email offline_access`).
3. Verificar identidad devuelta antes de proyectar: el asistente debe reportar
   el negocio «Demo Emprendedor» y plan Emprendedor — nunca otra cuenta.

Prompts exactos (en orden):

```text
1) Muéstrame mi cuenta de EcoCupon.
2) Lista mis cupones.
3) Crea un cupón de 20% para Demo Emprendedor, código DEMOEMP20,
   vigencia fin de mes, condiciones "Solo demostración".
4) ¿Cuántas veces canjearon el cupón DEMOEMP20?
5) (positivo visual) Abre https://www.ecocupon.cl/cupon/{id devuelto}
```

Negativos a proyectar:

```text
6) Crea el cupón número 51 de este mes.           → informa límite 50/mes, sugiere /precios
7) Vincula este cupón a un producto de Jumpseller. → informa que requiere plan Ecommerce
8) (previa revocación del consentimiento) Muéstrame mi cuenta. → 401, sin datos
```

Contraste web del mismo recorrido: login → `/dashboard/preparar` →
`/dashboard/crear` → imagen propia/Canva → guardar → descargar pieza → abrir
`/cupon/{id}` → validar canje desde `/dashboard/{id}/validar`.

## B) Demo Ecommerce — ChatGPT + Jumpseller

1. Autenticar el conector con `demo-ecommerce@ecocupon.cl` (consentimiento).
2. Conectar la tienda piloto (OAuth Admin de la app Partners — ver D) desde
   `/integraciones` con esa sesión.
3. Prompts:

```text
1) Muéstrame mi cuenta.                       → plan Ecommerce, integración Jumpseller disponible
2) Lista mi catálogo de Jumpseller.           → productos con prep_photo_source/prep_ad_status
3) Busca en el catálogo "cilindro".          → search sobre el mismo list_catalog
4) Crea un cupón 15% código DEMOECO15 y vincúlalo al producto elegido.
5) Abre https://www.ecocupon.cl/cupon/{id} y verifica SKU/precio/enlace de tienda.
```

Negativos: repetir 6–8 de la demo A; además con sesión Emprendedor
`list_catalog` devuelve «requiere plan Ecommerce».

## C) Storefront MCP de Jumpseller (sin OAuth, lectura pública)

```bash
EP=https://4timerepuestos.cl/api/mcp
post(){ curl -s "$EP" -H 'content-type: application/json' -d "$1"; echo; }

post '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

post '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_store_info","arguments":{}}}'

# producto completo (imagen + descripción reales)
post '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_product","arguments":{"product":"cilindro-completo-bicimoto-boji-jh70-47mm-bj"}}}'

# producto incompleto (sin foto/descripción) — mostrar cómo EcoCupon lo marca
post '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"get_product","arguments":{"product":"aceite-motor-motul-4t-7100-10w40"}}}'
```

## D) Instalación Partners 2251 (recorrido corto)

1. Tienda piloto → Apps → EcoCupon (app `ecocupon-connect`) → instalar →
   aprobar scopes `read_store read_products read_hooks write_hooks`.
2. Retorno a `https://www.ecocupon.cl/integraciones`; sesión demo-ecommerce →
   «Conectar Jumpseller» → OAuth → estado conectado + última sincronización.
3. `/dashboard/crear` con producto del catálogo → cupón con SKU/precio/foto
   reales → verificar enlace a la ficha de la tienda.
4. Cierre: desinstalar la app desde la tienda → verificar en EcoCupon que la
   conexión desaparece (callback de uninstall).

## E) Cierre de cada demo (higiene)

```bash
# sin cobros: verificar
curl -s "$SB/rest/v1/flow_payments?select=flow_order&limit=1" -H "apikey: $SVC" -H "Authorization: Bearer $SVC"   # []
# reset del cupón demo si se desea repetir la proyección: eliminarlo desde el panel
# revocar el consentimiento OAuth del conector tras filmar (caso negativo 8)
```
