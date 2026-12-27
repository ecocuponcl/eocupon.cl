# 03 — Cuentas de demostración aisladas

Creadas en Supabase de producción con perfiles dedicados; ninguna pertenece a
un comercio real ni toca cupones de 4Time Repuestos.

| Cuenta | Contraseña | plan_type | plan_ends_at | Uso |
| --- | --- | --- | --- | --- |
| `demo-emprendedor@ecocupon.cl` | *(1)* | `pro` | +30 días | recorrido Emprendedor: crear promoción manual, imagen propia/Canva, compartir enlace/QR, canje en EcoCupon.cl |
| `demo-ecommerce@ecocupon.cl` | *(1)* | `business` | +30 días | recorrido Ecommerce: catálogo Jumpseller, producto real con foto, cupón vinculado, canje con referencia a tienda |
| `sandbox-flow@ecocupon.cl` | *(1)* | `free` | — | usuario de pruebas transaccionales de Flow (limpio: sin suscripción, `flow_plan=null`) |
| `flowtest@gmail.com` | *(1)* | `free` | — | correo aceptado por el validador del sandbox de Flow (`customer/create`); perfil en blanco |

*(1) Contraseñas fuera del repositorio: se entregan por canal privado al
titular junto con el informe de cierre. Rota antes de cualquier revisión
externa que comparta el historial del proyecto.*

Aislamiento verificado (véase `04`): RLS impide que una cuenta lea o escriba
cupones, perfiles, catálogos o métricas de la otra; `mcp_oauth_read_v1` exige
consent OAuth propio.

## Recorridos de demostración sugeridos

**Emprendedor:** login → `/dashboard/preparar` (asistente de preparación) →
`/dashboard/crear` → subir imagen propia o importar de Canva → guardar →
descargar pieza → compartir enlace → abrir `/cupon/{id}` como consumidor →
canjear con el validador del panel.

**Ecommerce:** login → `/integraciones` → conectar Jumpseller (OAuth real de la
tienda de desarrollo) → `/dashboard/crear` con producto del catálogo (la ficha
precarga título/SKO/precio/foto) → vincular producto → compartir → verificar
que el QR lleva al cupón y el enlace lleva a la ficha de la tienda.

## Limpieza de las cuentas demo

No elimina datos de terceros; para reciclarlas:

```bash
# restablecer perfil (service key)
curl -X PATCH "$SB/rest/v1/profiles?id=eq.<uid>" -H ... \
  -d '{"plan_type":"free","plan_ends_at":null,"flow_subscription_id":null,"billing_period":null,"flow_customer_id":null,"flow_plan":null}'
```
