# Entorno de staging y E2E

## Estado actual

- Los e2e **no** corren contra producción: `e2e/global-setup.ts` aborta la corrida
  si `.env.local` o `NEXT_PUBLIC_SUPABASE_URL` apuntan al proyecto de producción,
  salvo que se exporte `E2E_ALLOW_PROD=1`.
- Las pruebas se ejecutan manualmente en un entorno de staging o local aislado, nunca al hacer push. Ver [publicación manual](./publicacion-manual.md).
- No hay un entorno de staging aislado confirmado para esta suite. Antes de reutilizar otro proyecto, verificar que no contenga datos reales ni sirva tráfico. Crear un proyecto remoto puede tener costo y requiere autorización.

## Qué tests escriben datos

| Spec | Escribe | Estado |
| --- | --- | --- |
| `registro-real.spec.ts` | Crea usuario real | Bloqueado con `test.fixme` |
| `crear-cupon.spec.ts` | Crea cupones | Requiere cuenta de prueba |
| `separacion-comercios.spec.ts` | Crea comercios y cupones | Requiere cuenta de prueba |
| `activacion-cupon.spec.ts` | Activa instancias | Salta sin credenciales |
| `compartir-enlace.spec.ts` | Suma contadores | Bloqueado con `test.fixme` |
| `contadores-vistas-compartidos.spec.ts` | Suma contadores | Requiere cupón autorizado |
| `acceso-login.spec.ts` | Solo lee | Seguro |
| `codigo-individual.spec.ts` | Lee y valida | Requiere cupón |
| `confirmacion-correo.spec.ts` | Solo lee | Seguro |

## Opción recomendada: proyecto Supabase de staging

1. Crear un proyecto Supabase (`ecocupon-staging`) — costo y autorización.
2. Aplicar las migraciones completas de la rama contra ese proyecto, sin copiar datos de clientes.
3. Configurar en `.env.local` (copia local para pruebas) o en variables locales no versionadas:

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
E2E_USER_EMAIL / E2E_USER_PASSWORD      # cuenta de prueba en staging
E2E_NEW_USER_EMAIL                      # registro; correo desechable
E2E_COUPON_ID                           # cupón de staging
```

4. Verificar las URLs y credenciales de staging, ejecutar `pnpm test:e2e` y revisar el informe local de Playwright. Registrar ejecución real, fallos y omisiones.
5. Nunca cargar esos secretos como `NEXT_PUBLIC_*` de producción.

## Opción sin costo: Supabase local

`supabase start` levanta Postgres, Auth y REST en Docker, y `db reset` aplica las
migraciones. Con ese entorno bastan `PLAYWRIGHT_BASE_URL` y las variables
locales; el guard deja de dispararse porque la URL ya no es producción.

En este equipo el intento del 2026-11-28 no llegó a estado healthy: analytics,
storage, realtime y studio agotaron sus health checks y el CLI detuvo los
contenedores. Antes de eso sí aplicó las migraciones `0001–0019`, así que el
esquema quedó correcto; falta un Docker con más recursos o usar un proyecto de
staging. También se corrigió `[db.seed] enabled = false` en `supabase/config.toml`:
apuntaba a `./seed.sql`, que no existe, y `seed.staging.sql` es una plantilla con
placeholders que no se puede ejecutar tal cual.

## Suite de pagos (`e2e/pago-suscripcion.spec.ts`)

Cubre, contra Flow Sandbox:

| Caso | Qué verifica |
| --- | --- |
| Suscripción | login, plan, tarjeta, retorno 303, plan Pro y `plan_ends_at` |
| Reintento | volver a pulsar el plan no crea una segunda suscripción |
| Re-suscripción | cancelar en Flow y volver a contratar crea una nueva |
| Aviso de pago | registra el cobro y el duplicado no extiende el periodo |
| Pago rechazado | `status: 3`, sin cobro y sin cambio de fecha |
| Importe distinto | se ignora (`ignored: "amount"`) |
| Token desconocido | responde 500 |
| Sin token | responde 400 |

Variables: `E2E_STAGING=1`, `E2E_USER_EMAIL/PASSWORD`,
`E2E_SUPABASE_URL`, `E2E_SUPABASE_SERVICE_ROLE_KEY`, `FLOW_E2E_API_KEY`,
`FLOW_E2E_SECRET_KEY` y `PLAYWRIGHT_BASE_URL`. La app bajo prueba debe correr con
`FLOW_ENV=sandbox`, las llaves de Sandbox y `NEXT_PUBLIC_SITE_URL` apuntando a la
URL de pruebas.

Diferencia importante: el aviso de Flow se **inyecta** llamando al mismo endpoint
que Flow usa, porque el callback real llega de servidor a servidor y necesita una
URL pública que puede no existir en local. El endpoint y su lógica son los mismos; lo que
no se ejercita es la entrega desde Flow.

## Ejecución manual de pagos

Configurar localmente las variables de staging y Flow Sandbox descritas arriba.
Confirmar que las URLs y las credenciales pertenecen a staging, no a producción.
Arrancar la app con esas variables y, con `PLAYWRIGHT_BASE_URL` apuntando al servidor aislado, ejecutar:

```bash
pnpm test:e2e -- e2e/pago-suscripcion.spec.ts
pnpm test:e2e:report
```

Si faltan credenciales o no se puede comprobar el aislamiento, no ejecutar la suite.


**No usar `E2E_ALLOW_PROD=1`**: la suite nunca debe correr contra producción.