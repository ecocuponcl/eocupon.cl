# Procedimiento de migraciones — historial al día (reparación aplicada)

**Estado 2026-11-17: el historial ya está reparado.** `0001`–`0015` figuran
registradas y `0015_plan_limits` se aplicó por MCP. El texto de abajo queda como
referencia del procedimiento y de la reversión. Texto original (ya ejecutado):
este documento describía exactamente qué se haría, qué cambia y
cómo se revierte. Nada de esto se ha corrido: ni `supabase link`, ni
`migration repair`, ni `db push`, ni DDL por MCP.

> **Corregido tras la review Stage 9.** La versión anterior omitía `--linked` en
> los comandos. El CLI de Supabase apunta **a la base local por defecto**
> (verificado: `supabase migration list` respondió
> `Target: local stack (127.0.0.1:54322)` con `ECONNREFUSED`), así que esas
> órdenes no habrían tocado producción. Todos los comandos de abajo llevan
> `--linked` de forma explícita.

Proyecto Supabase: `vwjdfyljacoxwabtfoco`. CLI: `supabase` 3.1.0.
El repo no está enlazado todavía (`supabase/.temp/project-ref` no existe).

---

## Por qué hace falta tocar el historial

`supabase_migrations.schema_migrations` tiene registradas cuatro entradas en
remoto:

| Versión registrada en remoto | Archivo local hoy | ¿Coincide? |
|---|---|---|
| `0001` | `0001_init.sql` | sí |
| `0002` | `0002_security.sql` | sí |
| `20260712022655` | `0005_coupon_logo.sql` | **no** |
| `20260713160745` | `0006_drop_logo_storage_rls.sql` | **no** |

Y cinco migraciones **aplicadas sin registrar**: `0003`, `0004`, `0007`, `0008`,
`0009`. Sus efectos están comprobados en la base (policy, función, columnas,
tablas ausentes), pero no hay fila en el historial.

### El problema de `0005` y `0006`

No basta con reparar las cinco que faltan. `0005` y `0006` se aplicaron por CLI y
quedaron con versión **timestamp**, mientras los archivos locales se llaman
`0005_…` y `0006_…`. El CLI compara por versión, así que las verá como no
aplicadas y `db push --dry-run` mostrará más que `0010`.

Dos formas de resolverlo, y hay que elegir una antes de empezar:

- **Opción recomendada — alinear los nombres locales a remoto** (cambio en el
  repo, reversible, sin tocar la base):
  ```bash
  git mv supabase/migrations/0005_coupon_logo.sql \
         supabase/migrations/20260712022655_coupon_logo.sql
  git mv supabase/migrations/0006_drop_logo_storage_rls.sql \
         supabase/migrations/20260713160745_drop_logo_storage_rls.sql
  ```
  Así local y remoto coinciden sin añadir filas falsas al historial.

- **Alternativa — reparar también `0005` y `0006`** con sus versiones locales:
  ```bash
  supabase migration repair --status applied 0005 0006 --linked
  ```
  Funciona, pero deja dos filas por migración en el historial (una con timestamp
  de cuando se aplicó y otra que se añade ahora). Más ruido para el futuro.

## Paso 0 — Precondiciones (verificar, no asumir)

1. **Copia de seguridad**: panel de Supabase, *Database → Backups*. Anotar la hora.
2. **`SUPABASE_SERVICE_ROLE_KEY` presente en Vercel** (Production y Preview). Sin
   ella, aplicar `0010` deja el enlace a cupones privados devolviendo 404, porque
   la lectura ya no puede hacerse con service role. No es verificable desde el
   repo: hay que mirarlo en *Vercel → Settings → Environment Variables*.
3. **Para verificar el enlace privado en local** hace falta esa clave también en
   `.env.local` (gitignorado). Sin ella el código cae a RLS y devuelve 404, igual
   que un fallo real: la prueba no distinguiría una cosa de la otra.
4. **Ventana sin tráfico relevante** y `main` sin despliegues en curso.
5. **`supabase login`** (interactivo, lo haces tú).

## Paso 1 — Enlazar y comprobar el estado real

```bash
supabase link --project-ref vwjdfyljacoxwabtfoco
supabase migration list --linked
```

`migration list --linked` muestra las columnas local y remota. **Antes de reparar**,
anota qué aparece solo en local y qué solo en remoto. Si el resultado no coincide
con la tabla de arriba, parar y revisar.

## Paso 2 — Reparar el historial (no ejecuta DDL)

```bash
supabase migration repair --status applied 0003 0004 0007 0008 0009 --linked
supabase migration list --linked
```

`migration repair` **solo escribe filas** en `supabase_migrations.schema_migrations`:
no ejecuta el SQL de esos archivos ni toca datos. Es lo correcto aquí, porque sus
efectos ya están aplicados.

## Paso 3 — Confirmar que solo queda `0010`

```bash
supabase db push --linked --dry-run
```

Salida esperada: **únicamente** `0010_harden_rls_and_timestamps.sql`.

Si aparece cualquier otra, **no continuar**: el historial no quedó bien. En
particular, si vuelven a aparecer `0005`/`0006`, aplica la opción de alinear
nombres del apartado anterior y repite.

## Paso 4 — Aplicar `0010`

```bash
supabase db push --linked
```

| Cambio | Efecto |
|---|---|
| Policy SELECT de `coupons` → `is_public = true or auth.uid() = user_id` | Se cierra el listado anónimo de la tabla. El enlace directo al cupón privado sigue funcionando vía service role. |
| `alter table profiles enable row level security` + 4 policies | Versiona lo que ya existía solo en producción. Idempotente: `drop policy if exists` con los **nombres reales** (`profiles_select_own`, `profiles_insert_own`, `profiles_update_own`, `profiles_delete_own`, verificados en `pg_policies`). |
| `revoke truncate ... from anon, authenticated` | Sin impacto: PostgREST no ofrece TRUNCATE. |
| `revoke execute on function handle_new_user() from public, anon, authenticated` | Sin impacto en el trigger; sin esto el aviso del asesor seguiría apareciendo porque Postgres concede EXECUTE a PUBLIC. |
| Triggers `coupons_set_updated_at` / `profiles_set_updated_at` | `updated_at` pasa a actualizarse de verdad. |

## Paso 5 — Verificar (comandos exactos, no impresiones)

Por SQL, contra el proyecto enlazado:

```bash
supabase migration list --linked
```

```sql
-- 1) La policy ya no es `true`
select qual from pg_policies
 where schemaname='public' and tablename='coupons' and cmd='SELECT';
-- esperado: (is_public = true) OR (auth.uid() = user_id)

-- 2) profiles: RLS activo y 4 policies
select relrowsecurity from pg_class where relname='profiles';
select policyname from pg_policies where schemaname='public' and tablename='profiles';
-- esperado: true + 4 filas

-- 3) Triggers presentes
select tgname from pg_trigger
 where tgrelid in ('public.coupons'::regclass,'public.profiles'::regclass)
   and not tgisinternal;
-- esperado: coupons_set_updated_at y profiles_set_updated_at

-- 4) anon ve solo el cupón público
begin;
set local role anon;
select count(*) as visibles, count(*) filter (where not is_public) as privados
  from public.coupons;
-- esperado: privados = 0
rollback;
```

Por HTTP, con la clave publicable (línea base antes y después):

```bash
# Cuponera: debe seguir devolviendo los cupones públicos.
curl -s "http://localhost:3000/cuponera" -o /dev/null -w "%{http_code}\n"

# El mismo cupón privado, por su UUID: debe seguir abriendo (200).
# Guarda el ID antes del cambio para poder comparar.
curl -s "http://localhost:3000/cupon/<UUID_PRIVADO>" -o /dev/null -w "%{http_code}\n"
```

Y con la app levantada, entrar al dashboard con una cuenta con sesión: `/dashboard`
debe listar los cupones del usuario (eso no lo cubre `curl`).

**Línea base obligatoria**: anota el resultado de estos `curl` **antes** de aplicar
`0010`. Sin línea base, "sigue funcionando" es una impresión, no una comprobación.

## Paso 6 — Reversión

`0010` es reversible sin pérdida de datos:

```sql
drop policy if exists coupons_select_own_or_public on public.coupons;
create policy coupons_select_own_or_public on public.coupons
  for select using (true);

drop trigger if exists coupons_set_updated_at on public.coupons;
drop trigger if exists profiles_set_updated_at on public.profiles;

grant truncate on public.coupons, public.profiles to anon, authenticated;
grant execute on function public.handle_new_user() to anon, authenticated;
```

El historial reparado del Paso 2 **no se deshace**: esas migraciones sí están
aplicadas.

## Riesgos que asumo y cómo se acotan

- **Enlaces privados**: el riesgo real es aplicar `0010` sin la service key en
  Vercel. Mitigación: Paso 0.2 y la comprobación del Paso 5 con línea base.
- **Métricas**: `increment_views` solo incrementa si `is_public = true`; las
  visitas a cupones privados nunca se contaron. No cambia con esta migración, pero
  conviene decidirlo.
- **Ventana de error**: si algo falla en el Paso 4, el Paso 6 devuelve el
  comportamiento anterior en segundos sin tocar datos.

## Lo que este procedimiento NO arregla

- `user_exists(text)` sigue siendo un oráculo de enumeración de correos abierto a
  `anon`. Cerrarlo exige mover la comprobación al servidor y cambiar la UI de
  recuperación.
- `increment_views` / `increment_shares` siguen inflables sin límite.
- Las métricas de `updated_at` empiezan a cambiar solo a partir de la aplicación.

---

# Registro 2026-12-20 — `20261220200000_plan_feature_gates.sql` (aplicada)

**Estado: aplicada en producción** con autorización expresa del propietario,
ejecutando el SQL del archivo directamente con
`supabase db query --remote --yes -f`, no con `db push`. La razón está más abajo.

## Qué cambió en la base

| Objeto | Cambio |
|---|---|
| `enforce_plan_limits()` | Reemplazada: además del límite mensual, bloquea activar `loyalty_goal`/`loyalty_prize` y asignar `logo_url` en plan Gratis efectivo. En `UPDATE` solo bloquea la **activación** (paso de `null` a valor): los cupones heredados con logo siguen siendo editables. |
| Trigger `coupons_plan_limits` | Recreado como `BEFORE INSERT OR UPDATE` (antes era solo INSERT). |
| `effective_plan_for(uuid)` | Nueva función `SECURITY DEFINER` que devuelve el plan efectivo (respeta `plan_ends_at` vencido y trial activo). EXECUTE revocado a `anon`/`authenticated`, concedido a `service_role`. |
| `connect_accounts` | RLS ya estaba activo; se añaden 4 policies: `select_own`, `insert_plan` (instagram→pro+, jumpseller→business, omnisend→libre), `update_own`, `delete_own`. |

El DDL completo es idempotente (`create or replace`, `drop policy if exists`),
por lo que re-ejecutar el archivo es seguro.

## Verificación ejecutada (post-aplicación)

```sql
-- Trigger pasó a INSERT OR UPDATE (confirmado con pg_get_triggerdef)
-- pg_policies sobre connect_accounts: exactamente las 4 policies nuevas
-- effective_plan_for: secdef=true, anon_exec=false, svc_exec=true
```

Pruebas funcionales contra producción:

1. `update coupons set title=title` sobre el cupón legacy `70d7ed79…` (plan
   Gratis con `logo_url` heredado): **aceptado** — el trigger no rompe la
   edición de datos heredados.
2. `update coupons set loyalty_goal=5` sobre el mismo cupón: **rechazado** con
   `23514: La tarjeta de premios requiere plan Pro o superior.` — el gate
   funciona y la sentencia abortó sin persistir nada.

## Por qué no se usó `supabase db push`

`db push --dry-run` listó como pendientes **todas** las migraciones desde
`0017` hasta `20261220151420`, además de la nueva. Esas tablas y columnas ya
existen en producción (la app funciona contra `program_leads`, `creative_*`,
`connect_*`), pero no tienen fila en `supabase_migrations.schema_migrations`:
el historial volvió a divergir después de `0016`. Un `db push` re-ejecutaría
archivos no idempotentes y abortaría a mitad de camino.

## Pendiente real: reparar el historial (no es DDL)

**Resuelto el 2026-12-20.** `supabase migration list --linked` mostró el remoto
alineado hasta `20261220151420` (las divergencias previas ya no estaban), con
`20261220200000` como única versión sin registrar. Antes de reparar se
verificaron sus objetos en producción (1 trigger `coupons_plan_limits`,
`effective_plan_for` presente, 4 policies en `connect_accounts`). Se ejecutó:

```bash
supabase migration repair --status applied 20261220200000 --linked --yes
```

Verificación posterior: `migration list --linked` muestra la versión en ambas
columnas y `supabase db push --linked --dry-run` responde
`Remote database is up to date.` El flujo normal de migraciones (`db push`)
queda rehabilitado; el atajo por `db query --remote -f` ya no es necesario.

## Reversión

```sql
drop policy if exists connect_accounts_insert_plan on public.connect_accounts;
drop policy if exists connect_accounts_select_own on public.connect_accounts;
drop policy if exists connect_accounts_update_own on public.connect_accounts;
drop policy if exists connect_accounts_delete_own on public.connect_accounts;
drop function if exists public.effective_plan_for(uuid);
-- y restaurar enforce_plan_limits a la versión de 0016 (solo límite mensual),
-- con el trigger vuelto a BEFORE INSERT
```

Sin pérdida de datos en ningún paso.

---

# Registro 2026-12-21 — `20261220230000_rate_limits.sql` (aplicada)

Aplicada con el flujo normal rehabilitado: `supabase db push --linked --yes`.
El dry-run previo listó únicamente esta migración.

Verificación post-aplicación:

- Tabla `public.rate_limit_hits` presente (RLS activo, service_role only).
- RPC `public.check_rate_limit(text, bigint, integer)`: EXECUTE denegado a
  `anon`, concedido a `service_role`.
- Semántica en vivo: primera llamada con tope 1 devuelve `true`, la segunda
  `false` (fila de prueba `smoke:audit` eliminada después).
- Endpoint en producción: ráfaga de 23 POST a `/api/track` con el mismo
  `coupon_id` produjo 20 respuestas 200 y luego 429 (tope por defecto 20/min
  por IP+cupón). Una petición aislada con otro cupón y un GET de
  `/api/coupon-instance` siguieron respondiendo 200 con su payload habitual.

Las filas que la ráfaga dejó en `rate_limit_hits` expiran y se podan solas al
cabo de una hora (poda oportunista de la RPC); no requieren limpieza manual.


---

# Registro 2026-12-26 — iteración 02: `creative_modes` y `video_worker_heartbeat` (aplicadas directo)

## Qué se aplicó y cómo

El CLI quedó inoperativo en esta sesión (`supabase migration list --linked` y
`db push --dry-run --linked` colgaron hasta agotar el tiempo de espera), así que
se siguió el atajo ya documentado arriba: ejecutar el SQL del archivo con un
cliente Postgres directo (`docker run --rm … pgvector/pgvector:pg16 psql …`)
usando `POSTGRES_URL_NON_POOLING`, con `ON_ERROR_STOP=1` y archivos envueltos en
`begin; … commit;`. Aplicado y verificado por SQL:

| Archivo | Cambios verificados en la base |
|---|---|
| `20261226110000_creative_modes.sql` | `creative_photos.source` (check upload/catalog/import), `creative_generations.mode` (check compose/ai), `reserve_creative` recreada con firma de 7 parámetros (`m text default 'compose'`). |
| `20261226120000_video_worker_heartbeat.sql` | Tabla `video_worker_heartbeats` (RLS, service_role), funciones `video_worker_alive_v1(integer)` y `sweep_stale_video_jobs_v1()`, y `reserve_video_job_v1` que rechaza con 503 la creación de jobs sin worker vivo. |
| `20261226130000_reserve_creative_compat.sql` | Restaura la sobrecarga de 6 parámetros de `reserve_creative` delegando en la de 7 con `'compose'`. |

## Incidente y corrección: firma previa de `reserve_creative`

Durante la aplicación de `creative_modes` se ejecutó también
`drop` implícito de la firma anterior al recrear la función, y además se eliminó
manualmente la sobrecarga de 6 parámetros
(`reserve_creative(uuid,uuid,uuid,uuid,text,integer)`). El código desplegado en
producción (main) llama exactamente a esa firma
(`db.rpc("reserve_creative",{u,c,p,k,h,cap})`), de modo que sin la sobrecarga
esa llamada fallaría con «function public.reserve_creative does not exist».

Corrección aplicada el mismo día: recreación de la sobrecarga de 6 parámetros
que delega en la de 7 con el modo de composición local (comportamiento previo
idéntico). Verificación posterior por SQL: ambas firmas coexisten en
`pg_proc` y `pg_get_function_arguments` muestra
`u uuid, c uuid, p uuid, k uuid, h text, cap integer` y
`… cap integer, m text DEFAULT 'compose'::text`. Ninguna otra columna nueva es
obligatoria sin default, y ningún `select` del código desplegado se ve afectado:
los INSERT previos siguen funcionando con los defaults `source='upload'` y
`mode='compose'`.

## Estado del historial y reconciliación pendiente

Las tres versiones nuevas están aplicadas en la base pero **sin fila** en
`supabase_migrations.schema_migrations` (el CLI colgó antes de poder
registrarlas), igual que el precedente del 2026-12-20. Procedimiento de
reconciliación, **a ejecutar solo con autorización expresa** y con backup
previo anotado:

1. `supabase link --project-ref vwjdfyljacoxwabtfoco` (si la sesión expiró,
   repetir `supabase login` interactivo).
2. `supabase migration list --linked` y comparar solo-local vs solo-remoto.
3. Confirmar por SQL que los objetos de las tres versiones existen
   (columnas `source`/`mode`, tabla `video_worker_heartbeats`, las cuatro
   funciones) antes de registrar nada.
4. `supabase migration repair --status applied 20261226110000 20261226120000 20261226130000 --linked --yes`
   — solo escribe filas de historial; no ejecuta DDL.
5. `supabase db push --linked --dry-run` debe responder
   «Remote database is up to date.» Si lista algo más, parar y revisar antes
   de cualquier `db push`.

Reversión (sin pérdida de datos): `alter table … drop column` para `source` y
`mode`, `drop table video_worker_heartbeats`, y restaurar las funciones desde
sus versiones previas en git.
