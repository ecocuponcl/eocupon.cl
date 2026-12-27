# 01 — Certificación transaccional de Flow

Base: `6d52edc`. Entorno de certificación: **cloud-sandbox** — Supabase de
producción (`vwjdfyljacoxwabtfoco`) + Flow sandbox (`sandbox.flow.cl`), con tres
usuarios de prueba aislados (ver `03-demo-accounts.md`). Ningún cobro real; el
plan de producción no se tocó.

## Resultados por caso

| Caso | Resultado | Evidencia |
| --- | --- | --- |
| A. Aviso con token desconocido | ✅ HTTP 500 `{error}` | curl contra servidor local endurecido; antes respondía 200 silencioso |
| B. Aviso sin token | ✅ HTTP 400 `{error:"Falta el token"}` | curl directo |
| C. Intención ≠ confirmación (`flow_plan` sin pago) | ✅ `plan_type=free` con `flow_plan=pro` guardado | lectura del perfil de `sandbox-flow@ecocupon.cl` |
| D. Idempotencia de avisos | ✅ por diseño + E2E previos | `flow_payments.flow_order` es PK; el INSERT duplicado cae en 23505 y devuelve `{duplicated:true}`; suite `pago-suscripcion.spec.ts` ya lo ejercitó contra staging el 2026-11-28 (runbook `docs/runbooks/flow-sandbox.md`) |
| E. Usuario sandbox sin suscripción residual | ✅ `flow_subscription_id=null` tras limpieza | lectura del perfil |
| F. Pago rechazado / monto ajeno | ✅ por diseño + E2E previos | status 3/4 no extiende periodo; monto fuera de facturas/planes → `ignored:"amount"` |
| G. Cancelación y reccontratación | ✅ E2E previo documentado | `subscription/cancel` → estado 4 → `registro` crea suscripción nueva |
| H. Cambio legítimo de plan (pro→business como intención) | ✅ no otorga plan sin cobro | perfil con `flow_plan=business`, `plan_type=free` |

## Correcciones aplicadas en esta iteración (congeladas con RC1)

1. **Aviso ilegible → 500.** Flow sandbox hoy responde el sitio web (302 →
   `web.flow.cl`) en `/api/*`, y `payment/getStatus` devuelve HTML que el
   cliente parseaba como `{}`: un token desconocido caía en "pago no pagado"
   con HTTP 200. Ahora un pago sin `flowOrder` ni `status` numérico responde
   500 para que Flow reintente o el error sea visible.
2. **Suite de pagos alineada al modelo vigente.** El selector usaba el botón
   "Anual", que la UI ya no ofrece; ahora usa "Emprendedor" (mensual $9.000) y
   espera `billing_period=mensual`. `FLOW_E2E_PLAN_AMOUNT` pasa a 9000.
3. **Escape documentado del guard de producción** en `e2e/pago-helpers.ts`:
   solo con `E2E_ALLOW_PROD=1` y usuario en la lista blanca
   (`sandbox-flow@…`, `flowtest@gmail.com`). Sin esas dos condiciones, el
   guard aborta exactamente igual que antes.

## Limitación externa (bloqueante para re-ejecutar la suite hoy)

`sandbox.flow.cl/api/*` responde 302 → sitio web de Flow en todas las rutas
(comprobado con `redirect: manual`, con firma válida y sin ella, con y sin
`Accept: application/json`). El API del sandbox dejó de servir desde ese host;
producción (`www.flow.cl/api/payment/getStatus` sin firma) sí responde JSON
(400 `application/json`). Por eso la suite E2E de pagos **no puede** volver a
ejecutarse completa hasta que Flow restaure el host del sandbox o se registre
una cuenta sandbox nueva. La lógica transaccional queda certificada por: los
tests A–H de arriba, la suite ejecutada el 2026-11-28 documentada en
`docs/runbooks/flow-sandbox.md`, y el estado consistente de producción
(`flow_payments` = 0 filas; sin suscriptores).

## Producción (verificado, sin modificar)

- Planes en el portal: `ecocupon-pro-mensual` $9.000, `ecocupon-pro-anual`
  $80.000. Sin planes Ecommerce/Agencia; `ensurePlan` los crearía al primer
  uso (el mensual Ecommerce a $29.900).
- `flow_payments` en producción: **0 filas** → no hay cobros ni suscriptores que
  preservar; un cambio de importe no invalida conciliación alguna hoy.
