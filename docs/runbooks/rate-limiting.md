# Rate limiting de endpoints públicos — diseño y operación

## Qué protege

| Ruta | Método | Ventana | Tope por defecto | Clave |
|---|---|---|---|---|
| `/api/track` | POST | 60 s | 20 por minuto | IP + coupon_id |
| `/api/track` | POST | 60 s | 240 por minuto | IP |
| `/api/coupon-instance` | POST | 60 s | 10 por minuto | IP |
| `/api/coupon-instance` | GET | 60 s | 240 por minuto | IP |

La deduplicación real de activaciones sigue siendo de la base: una instancia
activa por teléfono para el mismo cupón, y una sola fila por visita. El tope de
10 por minuto solo corta ráfagas de filas basura antes de gastar lecturas.

## Por qué en Postgres y no en memoria

La app corre en Vercel Fluid Compute: cada instancia de función es efímera y sin
memoria compartida, así que un contador en memoria no limita nada a nivel
global. Postgres ya es el sistema de registro de Ecocupon, la RPC es una
transacción corta con `pg_advisory_xact_lock` por clave, y la tabla se poda
oportunamente (ventanas de más de una hora se borran al abrir una nueva). Si el
tráfico crece hasta que este contador pese, migrar a Upstash es un cambio
localizado en `lib/rate-limit.ts`.

## Semántica

- Ventana fija por minuto por clave; la primera petición de la ventana cuenta 1.
- Los topes por IP son deliberadamente generosos: detrás de NAT corporativa o
  carrier-grade NAT hay muchos visitantes legítimos con la misma IP. El límite
  operativo real de `/api/track` es el específico por IP + cupón.
- No hay clave por usuario: estas rutas son de visitante; las acciones de
  comercio autenticado viven en `/api/connect` y en el MCP privado.

## Indisponibilidad

Si falla el limitador, el alta de una instancia devuelve 503. La consulta y la telemetría conservan continuidad con registro de error. Al alcanzar efectivamente el límite, el servidor devuelve 429.

## Ajustar topes sin tocar código

Variables de entorno (Vercel → Settings → Environment Variables):

```
RATE_LIMIT_TRACK_COUPON_PER_MIN=20
RATE_LIMIT_TRACK_IP_PER_MIN=240
RATE_LIMIT_INSTANCE_POST_IP_PER_MIN=10
RATE_LIMIT_INSTANCE_GET_IP_PER_MIN=240
```

## Implementación

- Migración: `supabase/migrations/20261220230000_rate_limits.sql`
  (`rate_limit_hits` + RPC `check_rate_limit`, solo `service_role`).
- Helper: `lib/rate-limit.ts` (`allowTrack`, `allowInstance`, `clientIp`).
- Rutas: `app/api/track/route.ts`, `app/api/coupon-instance/route.ts`.
- `node scripts/test-rate-limit.mjs` usa el módulo del servidor con una RPC simulada.
- `bash tests/database.sh` comprueba el contador y los permisos de la RPC en PostgreSQL.
