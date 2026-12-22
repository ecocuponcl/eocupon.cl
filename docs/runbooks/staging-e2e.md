# Entorno de staging y E2E

## Estado actual

La configuración global rechaza el proyecto productivo. Las suites con escrituras anteriormente bloqueadas requieren `E2E_ISOLATED=1` y tanto la aplicación como Supabase en localhost. Usar una copia sin secretos de producción y con datos ficticios. La comprobación SQL independiente está en `tests/database.sh`.

## Qué tests escriben datos

| Spec | Escribe | Estado |
| --- | --- | --- |
| `registro-real.spec.ts` | Crea usuario real | Requiere entorno aislado |
| `crear-cupon.spec.ts` | Crea cupones | Requiere cuenta de prueba |
| `separacion-comercios.spec.ts` | Crea comercios y cupones | Requiere cuenta de prueba |
| `activacion-cupon.spec.ts` | Activa instancias | Salta sin credenciales |
| `compartir-enlace.spec.ts` | Suma contadores | Requiere entorno aislado |
| `contadores-vistas-compartidos.spec.ts` | Suma contadores | Requiere cupón autorizado |
| `acceso-login.spec.ts` | Solo lee | Seguro |
| `codigo-individual.spec.ts` | Lee y valida | Requiere cupón |
| `confirmacion-correo.spec.ts` | Solo lee | Seguro |

## Opción recomendada: proyecto Supabase de staging

1. Crear un proyecto Supabase (`ecocupon-staging`) — costo y autorización.
2. En una base vacía aplicar las 41 migraciones en orden. Si se parte de la versión 35, comprobar firmas, respaldo y contratos antes de aplicar las seis restantes según [Homologación de 4Time](homologacion-4time.md).
3. Configurar en `.env.local` (copia local para pruebas) o en los secretos del CI:

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
E2E_USER_EMAIL / E2E_USER_PASSWORD      # cuenta de prueba en staging
E2E_NEW_USER_EMAIL                      # registro; correo desechable
E2E_COUPON_ID                           # cupón de staging
```

4. Los jobs de CI detectan secretos de staging. Revisar los casos omitidos en el reporte. Las pruebas que exigen localhost siguen requiriendo una base local.
5. Mantener las claves privadas fuera de las variables públicas y del repositorio.

## Ensayo local

Ejecutar `bash tests/database.sh` con Docker según [el procedimiento de homologación](homologacion-4time.md). Los servicios son efímeros. Para Playwright usar una instancia independiente, sin archivos de entorno reales. Con `E2E_ISOLATED=1` tanto la app como Supabase deben estar en localhost.

## Pagos en Flow Sandbox

La suite `e2e/pago-suscripcion.spec.ts` utiliza una app local compilada para staging. Iniciar la app desde una copia limpia con las URL y claves de staging, `NEXT_PUBLIC_SITE_URL=http://localhost:3000`, `FLOW_ENV=sandbox` y llaves de ensayo. Verificar los planes de ensayo y sus callbacks antes de iniciar. Nunca usar un proceso existente de origen desconocido.

En el proceso de Playwright configurar las mismas variables y además las siguientes.

- `PLAYWRIGHT_BASE_URL=http://localhost:3000` y `E2E_STAGING=1`.
- `E2E_SUPABASE_URL` y `E2E_SUPABASE_SERVICE_ROLE_KEY` del mismo proyecto de ensayo.
- `FLOW_E2E_API_KEY` y `FLOW_E2E_SECRET_KEY` iguales a `FLOW_API_KEY` y `FLOW_SECRET_KEY`. Ajustar `FLOW_E2E_PLAN_AMOUNT` al precio anual de Instagram en sandbox si difiere de 95200 CLP.
- `E2E_USER_EMAIL` nuevo y `E2E_USER_PASSWORD` de prueba. El job de pagos genera un alias con el ID y el intento de ejecución. Usar un dominio que acepte alias con +. La suite se detiene si ya existe el usuario. No elimina cuentas ni órdenes. Si se interrumpe, revisar las suscripciones en sandbox y cerrar los ensayos pendientes antes de repetir.

Ejecutar `pnpm exec playwright test e2e/pago-suscripcion.spec.ts --retries=0`. Sin secretos completos el job puede omitirse. Una omisión no acredita el pago.

| Caso | Resultado requerido |
| --- | --- |
| Alta anual por API y tarjeta | Factura pagada de inmediato, plan Instagram y vencimiento igual a la cobertura registrada. Para cobro diferido seguir el procedimiento manual. |
| Repetición del alta | Se mantiene una sola suscripción. |
| Dos avisos de una misma orden independiente pagada | Ambas notificaciones reciben 503, una entrada en conciliación por factura ausente y ningún cambio de acceso. |
| Pago rechazado | Estado 3 sin abono. |
| Importe ajeno al contrato | 503 y revisión del contrato sin extensión del periodo. |
| Token desconocido o ausente | 503 o 400 respectivamente. |
| Cancelación y nuevo intento durante el periodo pagado | Se conserva contrato y vencimiento sin otra suscripción. |

La suite inyecta avisos de órdenes independientes. Falta comprobar con un callback público aislado la entrega del proveedor, el duplicado de una factura válida, renovación, cancelación efectiva al vencer y nueva contratación. Registrar por separado Instagram mensual y Jumpseller mensual. Ver [procedimiento comercial](homologacion-4time.md).
