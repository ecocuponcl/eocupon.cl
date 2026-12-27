# 02 — Migraciones Supabase: orden, aplicación y reversión

## Estado al congelar RC1

`npx supabase migration list` muestra local y remoto (`ecobase`) al día hasta
`20261227200000` inclusive. No hay migraciones pendientes de aplicar.

## Orden de aplicación (hitos relevantes)

| Migración | Contenido | Reversión |
| --- | --- | --- |
| `0015_plan_limits` | `trial_ends_at`, trigger `enforce_plan_limits` | `drop trigger coupons_plan_limits; drop function enforce_plan_limits(); alter table profiles drop column trial_ends_at;` |
| `0016_flow_subscriptions` | `rut`, `flow_customer_id`, `flow_subscription_id`, `billing_period`, `plan_ends_at`, tabla `flow_payments` (PK `flow_order`) | `drop table flow_payments;` + `alter table profiles drop column` por cada campo; `drop constraint profiles_rut_check` antes |
| `20261220045400` | tablas `connect_*` y grants revocados a anon/authenticated | revertir grants con cautela; los hooks de la app dependen de service_role |
| `20261220200000` | `effective_plan_for()`, gates loyalty/logo en el trigger, RLS `connect_accounts` | `drop function effective_plan_for(uuid);` y recrear la versión previa del trigger |
| `20261227103000` | `mcp_oauth_read_v1` + lecturas MCP con consent OAuth | `drop function mcp_oauth_read_v1(...);` — dejaría el MCP OAuth sin lecturas |
| `20261227200000` | precedencia plan pagado > trial en `effective_plan_for` y `enforce_plan_limits`; `agencia` en límites | restaurar la versión SQL anterior de ambas funciones (git revert de la migración); no cambia esquema, solo cuerpos de función |

Reversión general: ninguna migración RC1 destruye datos; revertir es recrear la
función/trigger previa o eliminar columnas agregadas. Hacerlo siempre con
respaldo (`supabase db dump`) y en ventana acordada.

## Aplicación

```bash
npx supabase db push          # local (127.0.0.1:54322)
npx supabase db push --remote # proyecto ecobase (producción) — SOLO con autorización
npx supabase migration list   # verificar paridad local/remoto
```

## Verificación post-aplicación (ejecutada en local)

- RLS: `coupon_instances`, `redemptions`, `profiles`, `flow_payments` → 0 filas
  para anon; `connect_accounts`/`connect_posts` → `permission denied` (sin GRANT).
- `mcp_oauth_read_v1` sin consent → `42501 Active OAuth consent required`.
- Lógica del plan: 12 tests (`tests/plans.test.mjs`) cubren precedencia
  plan-activo > trial, vencimientos y valores inválidos.
