# Validación del circuito de fidelización — 2026-12-30

Commit verificado: `bb8d632` sobre `origin/main` (`e920332`).
Alcance: sellos idempotentes, tarjeta de premios, reinicio, cupones
tradicionales, RLS/aislamiento y base de Google Wallet.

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
staging local (semillas incluidas, sin tocar producción). Ejecución de esta
sesión: **PASS=20 FAIL=0**. Cubre:

- Anon sin sesión no puede ejecutar `record_stamp` (permiso denegado).
- Sellos sucesivos 1→2→3 con `stamps` correcto y `goal=3`.
- **Idempotencia**: misma clave reenviada devuelve `idempotent=true`, mismo
  `redemption_id`, sin fila nueva.
- **Concurrencia real** (5 `curl` en paralelo): misma clave produce exactamente
  1 `redemption_id` distinto; claves distintas producen 5 respuestas `ok` y
  5 filas. Verificación física final: filas == claves distintas (10==10).
- Reinicio por el dueño (`true`), sello post-reinicio con `stamps=1`.
- Aislamiento: el segundo comercio recibe `not_owned` al sellar y `false` al
  reiniciar; RLS le muestra 0 canjes del primero.
- Instancia inactiva → `inactive`; campaña vencida → `campaign_expired`.
- Cupón tradicional (`once`): el índice único bloquea el doble canje; conteo
  final de la instancia tradicional queda en 1.

Los mismos escenarios fallidos/exitosos quedaron registrados durante la sesión
con llamadas PostgREST manuales; el script los consolida para re-ejecutar.

## 3. Endpoints de Google Wallet — autorización (revisión de código)

- `/api/wallet/link` (`GET`): sin sesión de consumidor **por diseño** (el
  `instance_id` es la capability, igual que la URL recuperable). Devuelve 503
  `{available:false, reason:"no_credentials"}` sin las variables de entorno;
  400 si el cupón no es tarjeta de premios; 404 instancia inexistente/inactiva.
- `/api/wallet/sync` (`POST`): exige sesión del comercio y verifica que el
  `coupon.user_id` coincida con `auth.uid()`; sin sesión → 401, ajeno → 403.
- `/api/redeem` (`GET`/`POST`): exige sesión del comercio y comprueba
  propiedad antes de confirmar (preexistente, reauditado).
- `/api/loyalty/reset`: exige sesión y delega en `reset_loyalty_card`
  (verificación de dueño dentro de la RPC).
- JWT de Wallet firmado RS256 solo con `GOOGLE_WALLET_PRIVATE_KEY`; el QR del
  objeto contiene únicamente el `instance_id` (UUID opaco), sin email/teléfono.

**No verificado por HTTP en esta sesión**: el terminal bloqueó levantar el
servidor de desarrollo, así que los códigos 401/403/503 de estos handlers no
se dispararon contra un servidor real. Quedan como pruebas pendientes junto a
la lista de la sección 6.

## 4. Regresión

- `tsc --noEmit`: sin errores.
- `eslint .`: 0 errores (7 advertencias `no-img-element` preexistentes).
- `pnpm build`: exitoso; `/manifest.webmanifest` se sirve estático.
- `node --test tests/plans.test.mjs tests/creative-qr.test.mjs`: 14/14 pass.
- Rutas comerciales protegidas intactas (sin modificaciones en esta capa):
  `app/integraciones/`, `app/dashboard/page.tsx`,
  `components/merchant-onboarding.tsx`, `lib/commercial-guide.ts`,
  `plugin-package/`.

## 5. APK / TWA

**No existe APK/TWA previa en el repositorio** (auditoría con búsqueda de
`android|twa|apk|bubblewrap|assetlinks`: sin resultados, salvo el placeholder
añadido). No hay keystore ni firma que conservar. Lo que sí existe tras
`bb8d632`: manifiesto PWA (`/manifest.webmanifest`), iconos 192/512 y
atajos, y `public/.well-known/assetlinks.json` con el SHA-256 pendiente de
reemplazar. Generar la APK requiere Bubblewrap con JDK/Android SDK y el
SHA-256 real del keystore — acciones que implican herramientas externas y
firme de paquete, fuera de lo ejecutable en esta sesión.

## 6. Pruebas pendientes (explícitas, no realizadas)

1. **HTTP real de handlers**: 401/403/503 de `/api/wallet/link`,
   `/api/wallet/sync`, `/api/redeem`, `/api/loyalty/reset` contra un servidor
   apuntando a staging (se creó `.env.local` local, ignorado por git, para
   ese fin).
2. **Cámara en Android físico** (Moto G53 si está disponible): escaneo del QR
   del consumidor desde `/dashboard/[id]/validar` con el
   `Permissions-Policy` de cámara habilitado en esa ruta.
3. **Cámara en iOS Safari**: BarcodeDetector no está garantizado; validar el
   fallback a jsqr.
4. **Emisión real de Wallet**: requiere credenciales de emisor (sección 7);
   hasta entonces el botón no se renderiza y el endpoint responde 503.
5. **APK instalable**: Bubblewrap + `assetlinks.json` con SHA-256 real.

## 7. Credenciales necesarias para Google Wallet (nombres, sin secretos)

- `GOOGLE_WALLET_ISSUER_ID` — ID numérico del emisor (Google Pay & Wallet
  Console, tras el onboarding del emisor).
- `GOOGLE_WALLET_SERVICE_EMAIL` — correo del service account de Google Cloud
  con acceso `Wallet Object Issuer`.
- `GOOGLE_WALLET_PRIVATE_KEY` — clave privada RSA del service account (PEM,
  saltos de línea como `\n` literales).
- Descarga del badge oficial «Add to Google Wallet» a
  `public/integrations/google-wallet-badge.png` (el botón hoy usa fallback de
  texto si falta).
- Publicación de la clase (`reviewStatus: underReview`) para eliminar el
  prefijo «[TEST ONLY]». Hasta entonces, modo de prueba autorizado solamente.

## 8. Estado de main

`bb8d632` consolidado en main local sobre `origin/main e920332`. Sin ramas
nuevas, sin GitHub Actions, sin despliegues. Archivos no rastreados
preexistentes (capturas `meta-*.png`) se dejaron intactos.
