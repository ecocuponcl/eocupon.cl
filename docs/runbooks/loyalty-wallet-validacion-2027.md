# Validación del circuito de fidelización — 2026-12-30 (cierre comercial)

Commits verificados: `bb8d632` → `9d8019d` (+ fix del handler en el commit de
cierre) sobre `origin/main` (`e920332`). Estado de main: local **ahead** de
`origin/main`; la sincronización queda diferida según la sección 9. Alcance:
sellos idempotentes, tarjeta de premios, reinicio, cupones tradicionales,
RLS/aislamiento, endpoints HTTP reales, Google Wallet como integración
opcional e inventario APK/TWA.

## 1. Migración `20270101120000_redemption_idempotency`

Aplicada **solo en staging local** (`npx supabase db push`). Producción sin
tocar. Verificación posterior:

| Objeto | Estado |
| --- | --- |
| `redemptions.idempotency_key` (text) | Presente |
| `redemptions_idempotency_idx` unique parcial `WHERE idempotency_key IS NOT NULL` | Presente |
| `record_stamp(uuid, text)` SECURITY DEFINER | Presente |
| `reset_loyalty_card(uuid)` SECURITY DEFINER (preexistente) | Presente |
| EXECUTE en ambas RPC: solo `authenticated`/`service_role` (revoke `public`/`anon`) | Verificado |
| RLS habilitado en `redemptions`, `coupon_instances`, `coupons`, `plan_codes` | Verificado |

## 2. Suite ejecutable

`scripts/test-loyalty-idempotency.sh` reproduce todo el circuito contra el
staging local (semillas incluidas, sin tocar producción). Ejecución registrada:
**PASS=20 FAIL=0**. Cubre: anon sin sesión (permiso denegado), sellos
1→2→3, idempotencia por clave (mismo `redemption_id`, `idempotent=true`),
concurrencia real con claves iguales (1 fila) y distintas (5 filas), reinicio
por dueño, aislamiento entre comercios (`not_owned`/`false`/RLS 0 filas),
instancia inactiva, campaña vencida y doble canje de cupón tradicional
bloqueado por índice único. Verificación física final: filas == claves
distintas.

## 2b. Pruebas HTTP reales (sesión de cierre)

El bloqueo previo del servidor se resolvió ejecutando `next start` sobre el
build de producción (`PORT=3100 ./node_modules/.bin/next start`, con
`.env.local` local apuntando al staging) en lugar de `next dev`. Rutas
estáticas TWA verificadas: `/manifest.webmanifest` y
`/.well-known/assetlinks.json` responden 200.

**Sin sesión (curl):** `GET /api/redeem` → 401; `POST /api/redeem` → 401;
`POST /api/loyalty/reset` → 401; `GET /api/wallet/link` → 503
`{available:false, reason:no_credentials}`; `POST /api/wallet/sync` → 503;
`/api/wallet/link` con `instance_id` inválido → 503 (la compuerta de
credenciales precede la validación).

**Con sesión real de comerciante** (login por navegador contra GoTrue del
staging y `fetch` same-origin desde `/dashboard`), batería A1–A13:

| # | Escenario | Resultado |
| --- | --- | --- |
| A1 | Sello con clave nueva | 200, `stamps:1, goal:3, idempotent:false` |
| A2 | Misma clave reenviada | 200, mismo `redemption_id`, `idempotent:true`, `stamps:1` |
| A3 | Clave distinta | 200, `stamps:2` |
| A4 | Escaneo consecutivo accidental con clave nueva | 200, `stamps:3` (alcanza la meta) |
| A5 | Sello adicional tras la meta | 200, `stamps:4` — acumula en la tarjeta completada; el premio solo se acredita con el reinicio confirmado por el comercio (ver 2c) |
| A6 | Cupón tradicional: primer canje | 200 con `redemption_id` |
| A7 | Cupón tradicional: segundo canje | 409 `already_redeemed` |
| A8 | Sellar instancia de otro comercio | 403 «Sin permiso para este cupón» |
| A9 | Reiniciar tarjeta de otro comercio | 403 «Sin permiso para esta tarjeta» |
| A10 | Reinicio de tarjeta propia | 200 `{ok:true}` |
| A11 | Sello post-reinicio | 200, `stamps:1` |
| A12 | `POST /api/wallet/sync` sin credenciales | 503 `{ok:false, reason:no_credentials}` — Wallet opcional |
| A13 | `GET /api/wallet/link` consumidor | 503 `no_credentials`; la página de tarjeta del consumidor responde 200 sin Wallet |

**Defecto real encontrado y corregido:** la primera corrida devolvía 401
«No autenticado» en toda sellada HTTP de tarjeta. Causa: el handler invocaba
`record_stamp` con el cliente service role, de modo que `auth.uid()` era NULL
dentro de la RPC SECURITY DEFINER. Corrección: invocar la RPC con el cliente
de sesión (`supabase.rpc`). El reinicio ya usaba el cliente de sesión y los
cupones tradicionales insertan con admin sin depender de `auth.uid()`, razón
por la que A6–A7 y A9–A10 pasaron incluso antes del fix. Tras reconstruir y
reiniciar el servidor, la batería completa pasó.

**Carrera HTTP sellados + reinicio simultáneos** (6 POST `/api/redeem` con
claves distintas + 1 POST `/api/loyalty/reset` en `Promise.all`): las 7
llamadas respondieron 200; verificación física posterior: `filas_totales=11`,
`sellos_tarjeta_actual=4`, `historico_previo=7`. La tarjeta nueva cuenta
exactamente los canjes con `redeemed_at` estrictamente posteriores al reloj
del reinicio; ningún sello se pierde ni se cuenta doble.

### 2c. Casos específicos pedidos

- **Escaneos consecutivos accidentales con claves diferentes**: cada
  confirmación distinta acredita un sello (A3/A4). El guardián frente al
  accidente es el diálogo de confirmación del validador; el backend no
  deduplica claves distintas por diseño (cada confirmación es una visita
  real). Comportamiento documentado como esperado.
- **Doble canje de premio**: alcanzar la meta no acredita premio por sí solo;
  solo el comercio reinicia tras entregarlo (A5 + A10). Un segundo reinicio
  únicamente adelanta el reloj y no genera premio adicional. La entrega
  física sigue siendo responsabilidad del mostrador.
- **Concurrencia durante el reinicio**: carrera HTTP descrita arriba, con
  invariante físico verificado en la base.
- **Autosellado del consumidor**: el consumidor opera sin cuenta; cualquier
  POST sin sesión recibe 401 (curl). Un comercio autenticado ajeno al cupón
  recibe 403 (A8/A9); a nivel RPC, un `authenticated` no dueño recibe
  `not_owned` (suite T10). No existe ruta que permita al titular de la
  instancia acreditar sellos.

### 2d. Auditoría de las ocho migraciones aplicadas en staging

Migraciones: `20261227210000`, `20261227220000`, `20261227230000`,
`20261228100000`, `20261228120000`, `20261228160000`, `20261229100000`,
`20270101120000`.

| Función SECURITY DEFINER | search_path | Referencias calificadas | EXECUTE |
| --- | --- | --- | --- |
| `record_stamp` | `public` | sí | authenticated/service_role |
| `reset_loyalty_card` | `public` | sí | authenticated/service_role |
| `handle_new_user` | `public` | sí | service_role (trigger) |
| `mcp_oauth_catalog_v1` | vacío | sí (`public.`/`auth.` en cada FROM/JOIN) | authenticated/service_role |
| `mcp_oauth_read_v1` | vacío | sí | authenticated/service_role |
| `grant_jumpseller_ecommerce_trial` | vacío | sí | service_role únicamente |

El `search_path` vacío es más restrictivo que `public` (impide secuestro por
objetos homónimos); se verificó que todos los cuerpos califican esquema en cada
tabla y función (`public.*`, `auth.uid()`), por lo que es seguro. Ninguna
función tiene EXECUTE para `public` ni `anon`. Tablas nuevas de estas
migraciones — `jumpseller_ecommerce_trials`, `coupon_store_orders`,
`deletion_requests` — con RLS habilitado y **cero políticas** (acceso
service_role únicamente), grants acotados. Aislamiento entre comercios:
RLS de `redemptions`/`coupon_instances` re-verificado en la suite (T11/T12) y
por HTTP (A8/A9).

## 3. Wallet como integración opcional

- `/api/wallet/link`: HTTP real 503 `no_credentials` sin variables de entorno;
  también 503 ante `instance_id` inválido porque la compuerta precede la
  validación. Sin sesión de consumidor por diseño (`instance_id` = capability).
- `/api/wallet/sync`: HTTP real 503 `{ok:false, reason:no_credentials}` (A12).
  Con credenciales exigirá sesión del comercio y propiedad del cupón.
- La página del consumidor de tarjeta responde 200 sin Wallet; el botón no se
  renderiza sin credenciales y `sync` es best-effort tras cada sello.
- JWT firmado RS256 solo con `GOOGLE_WALLET_PRIVATE_KEY`; el QR del objeto
  Wallet contiene únicamente el `instance_id` (UUID opaco).

## 4. Regresión

- `tsc --noEmit`: sin errores (repetido tras el fix del handler).
- `eslint .`: 0 errores (7 advertencias `no-img-element` preexistentes).
- `pnpm build`: exitoso; 59/59 páginas generadas tras el fix;
  `/manifest.webmanifest` se sirve estático.
- `node --test tests/plans.test.mjs tests/creative-qr.test.mjs`: 14/14 pass.
- Advertencia preexistente no bloqueante: `themeColor` en `app/auth/error`
  debe migrarse al export `viewport` (Next.js 16).
- Rutas comerciales protegidas intactas: `app/integraciones/`,
  `app/dashboard/page.tsx`, `components/merchant-onboarding.tsx`,
  `lib/commercial-guide.ts`, `plugin-package/`.

## 5. APK / TWA — inventario localizado en la Mac (sin regenerar firma)

Proyectos reales encontrados fuera del repo web:

| Objeto | Ruta / valor |
| --- | --- |
| Proyecto TWA | `~/dev/EcoCuponTwa` (Gradle 9.4.1, AGP 9.2.0, ABH 2.8.0) |
| applicationId TWA | `cl.ecocupon.twa` · versionName `0.1.3` · versionCode 4 · minSdk 26 |
| APK release sin firmar | `~/dev/EcoCuponTwa/app/build/outputs/apk/release/app-release-unsigned.apk` (2026-12-15) |
| APK firmado final | No presente actualmente en disco (limpieza previa); regenerable con el script de firma sin crear clave nueva |
| Clave de firma dedicada | `~/.ecocupon-twa-signing/ecocupon-twa.p12` + `password` (presencia verificada; secretos no expuestos) |
| Script de firma | `~/dev/EcoCuponTwa/tools/firmar-en-mac.sh` (zipalign + apksigner con la clave existente; imprime certificados y sha256 del APK) |
| Script de compilación | `~/dev/EcoCuponTwa/tools/compilar-en-mac.sh` (distribución Gradle fijada) |
| DAL del TWA | `~/dev/EcoCuponTwa/dal-fingerprint.txt`: package `cl.ecocupon.twa`, SHA-256 `63:3F:12:83:8D:00:BB:F4:1B:53:4E:77:C6:94:AB:7D:C6:B5:0F:D8:08:09:38:9F:6F:D0:B3:E9:0E:DA:86:95`, origen `https://www.ecocupon.cl` |
| Repo web | `public/.well-known/assetlinks.json` actualizado en el commit de cierre con ese package + huella (sin secretos) |
| Piloto nativo | `~/dev/EcoCuponAndroidPiloto` · applicationId `cl.ecocupon.piloto` · versionName `0.1.0` · APK debug en `app/build/outputs/apk/debug/` |
| Menciones Moto G53 | No hay registro textual en estos proyectos; la prueba física previa no dejó evidencia archivada (pendiente re-registrar) |

El repo web originalmente no contenía APK previa; la identidad y firma viva
residen en `EcoCuponTwa`. No se regeneró ninguna clave ni se refirmó nada en
esta sesión.

## 6. Prueba física de cámara en Android — procedimiento preparado

Prerrequisitos: Moto G53 (o cualquier Android 8+) con Chrome actualizado;
servidor accesible (staging o producción); cuenta demo de comercio con un
cupón de tarjeta de premios activo; segundo dispositivo (o impresión) con el
QR de la instancia del consumidor.

1. Abrir `/auth/login`, iniciar sesión con la cuenta demo del comercio.
2. Entrar al cupón de tarjeta → «Validar/Sellar»
   (`/dashboard/<coupon>/validar`).
3. Pulsar «Escanear QR con cámara» y aceptar el permiso de cámara (la ruta
   habilita `Permissions-Policy: camera=(self)`; el resto del sitio sigue
   bloqueado).
4. Apuntar al QR del consumidor
   (`/cupon/<id>/activar/<instanceId>` en el segundo dispositivo): el modal
   debe cerrar, poblar el UUID y abrir el diálogo de confirmación.
5. Confirmar el sello y verificar «X de Y sellos»; repetir hasta la meta,
   entregar premio y validar el reinicio (`stamps` vuelve a 0/1).
6. Registrar: modelo Android, versión de Chrome/WebView, capturas del permiso,
   del escaneo y del resultado, y cualquier fallback a jsqr si
   `BarcodeDetector` no existiera.
7. Casos negativos en el mismo dispositivo: QR vencido (campaña caducada) y
   código ajeno (403). iOS Safari queda pendiente: confirmar detección por
   BarcodeDetector o fallback jsqr con el mismo guion.

## 7. Credenciales necesarias para Google Wallet (nombres, sin secretos)

- `GOOGLE_WALLET_ISSUER_ID` — ID numérico del emisor (Google Pay & Wallet
  Console, tras el onboarding).
- `GOOGLE_WALLET_SERVICE_EMAIL` — service account de Google Cloud con rol
  `Wallet Object Issuer`.
- `GOOGLE_WALLET_PRIVATE_KEY` — clave privada RSA del service account (PEM,
  `\n` literales).
- Badge oficial «Add to Google Wallet» en
  `public/integrations/google-wallet-badge.png` (hoy hay fallback de texto).
- Clase en `underReview` para eliminar «[TEST ONLY]». Hasta entonces, modo de
  prueba autorizado solamente.

## 8. Pendientes explícitos

1. Prueba física de cámara en Android (procedimiento de la sección 6) y su
   equivalente en iOS; archivar evidencia y modelo.
2. Regeneración del APK firmado `EcoCupon-TWA.apk` con la clave existente
   (`tools/firmar-en-mac.sh`) cuando se disponga de Android Studio/JDK; no
   crear clave nueva.
3. Verificación DAL contra `https://www.ecocupon.cl/.well-known/assetlinks.json`
   una vez desplegado el assetlinks real (huella ya cargada en el repo).
4. Emisión real de Wallet cuando existan credenciales de emisor (sección 7).
5. Migración menor pendiente: mover `themeColor` de `app/auth/error` al export
   `viewport`.

## 9. Estado de main y promoción segura a producción

`origin/main` = `e920332` (verificado con `git ls-remote`). Main local está
adelantado con `bb8d632`, `9d8019d` y el commit de cierre (fix del handler +
assetlinks real + este runbook). **No se hizo push**: las pruebas
automatizadas pasaron, pero falta completar la revisión de efectos sobre
producción antes de publicar, conforme al criterio acordado.

Procedimiento seguro de promoción (orden estricto, sin Actions):

1. **Ventana y respaldo**: confirmar ventana de bajo tráfico; respaldar la
   base de producción (dump/backup de Supabase) y anotar el hash de main.
2. **Alcance de migraciones**: listar pendientes en producción con
   `npx supabase migration list` (remoto). Esperadas: las ocho auditadas en
   staging más cualquier posterior; revisar diff de cada archivo antes de
   aplicar.
3. **Código primero, migración después**: publicar el deploy de la app
   (manejo manual vigente, sin CI) con las variables de entorno de producción
   intactas; sin variables nuevas de Wallet hasta existir emisor.
4. **Aplicar migraciones** con `npx supabase db push` (remoto) y verificar:
   columna `idempotency_key`, índice parcial, RPCs `record_stamp` /
   `reset_loyalty_card`, grants (sin EXECUTE para anon/public) y RLS de las
   tablas nuevas — mismas consultas de la sección 2d contra producción.
5. **Humo de producción**: login de comercio demo; sellar y reiniciar una
   tarjeta de prueba; cupón tradicional canje/doble canje (409); `GET
   /api/wallet/link` → 503 sin credenciales; consumidor ve su tarjeta (200).
6. **Rollback**: las migraciones son aditivas (columna, índice parcial, RPCs,
   tablas nuevas sin políticas); si hiciera falta revertir, eliminar el índice
   y la columna restaura el esquema previo sin pérdida de canjes históricos,
   y el deploy puede re-publicarse desde `origin/main` anterior.
7. **Push de main**: solo tras completar 1–6 y archivar evidencia en este
   runbook; push único y verificable (`git push origin main`), sin fuerza.

## 10. Entorno local de pruebas

- `.env.local` (ignorado por git) apunta al staging local de Supabase
  (`127.0.0.1:54321`) con las claves demo del CLI; permite repetir las
  pruebas HTTP con `next start`.
- Usuarios demo de staging: `merchant_test@ecocupon-staging.test` /
  `merchant_other@ecocupon-staging.test` (contraseñas de prueba creadas vía
  API admin de GoTrue en esta sesión; rotables). El usuario crudo insertado
  directamente en `auth.users` fue eliminado y recreado correctamente.
- Semillas de cupones/instancias con UUID fijos documentados en
  `scripts/test-loyalty-idempotency.sh`.
