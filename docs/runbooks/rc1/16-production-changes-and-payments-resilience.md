# 16 — Escrituras en producción durante las pruebas + resiliencia de pagos

## A) Registro exacto de escrituras en Supabase de producción

Durante las iteraciones de certificación (base `71719d6` → cierre), con el
proyecto `vwjdfyljacoxwabtfoco`:

| Objeto | Escritura | Detalle |
| --- | --- | --- |
| Esquema | migraciones aplicadas | `20261227103000_mcp_oauth_scoped_reads.sql` y `20261227200000_fix_effective_plan_precedence.sql` (funciones/triggers; sin datos) |
| auth.users | 4 usuarios creados | `sandbox-flow@ecocupon.cl`, `demo-emprendedor@ecocupon.cl`, `demo-ecommerce@ecocupon.cl`, `flowtest@gmail.com` — todos con `email_confirm=true` |
| profiles | filas creadas por trigger (4) + PATCH de campos | `rut`, `plan_type`, `plan_ends_at` (+30 días en las demo), `business_name`, `flow_plan` (transitorio en sandbox-flow, restaurado a `null`) |
| flow_payments | **0 escrituras** | verificado: la tabla está vacía |
| coupons / coupon_instances / redemptions | **0 escrituras** | los E2E de cupones corrieron en Supabase local |
| connect_* | **0 escrituras** | no se conectó ni desconectó ninguna tienda |
| oauth_clients / consents | **0 escrituras** | DCR no ejecutado con cliente real |
| Flow producción | **0 escrituras** | solo lecturas (`plans/get`); `plans/create` se ejecutó únicamente contra sandbox |
| Cupones/tienda de 4Time Repuestos | **0 escrituras** | únicamente lecturas HTTP/JSON-RPC públicas |

Limpieza pendiente opcional (autorización del titular): conservar las 4 cuentas
para las demos (`14`) o eliminarlas con `auth.admin.deleteUser(uid)`.

## B) Idempotencia, reintentos y recuperación de pagos — consolidado

- **Aviso duplicado**: `flow_payments.flow_order` es PK; el reenvío del mismo
  token cae en `23505` → respuesta `{duplicated:true}` sin extender el periodo
  (evidenciado por la suite del 28-11; diseño vigente sin cambios).
- **Reintentos de Flow**: el callback responde 5xx solo ante fallo real (error
  de proveedor o aviso ilegible — ahora también token desconocido → 500), y
  200 en los casos procesables (rechazado/anulado/ignorado) para que Flow no
  reenvíe indefinidamente.
- **Recuperación ante fallos**: cobro rechazado → periodo intacto, warn con
  `flowOrder`; tarjeta enrolada sin factura pagada → `estado=pendiente` con
  suscripción guardada y sin plan otorgado; aviso futuro del callback otorga el
  plan (`flow_plan`); suscripción viva → no se duplica (`customer/getSubscriptions total=1`); cancelada/terminada → `registro` crea una nueva.
- **Cambios legítimos de plan**: la intención (`flow_plan`) nunca otorga acceso
  sin cobro confirmado; el callback no degrada un plan superior activo (warn
  si `flow_plan` < `plan_type` vigente).
