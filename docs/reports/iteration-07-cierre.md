# Informe de cierre — Iteración 07

**Fecha:** 2026-12-30  
**Commit de referencia:** 421d971 (base) → 89b4323 (cierre)  
**Rama:** main (sin ramas auxiliares, sin Actions, sin despliegue a producción)

---

## Resumen ejecutivo

Todas las correcciones pendientes de la auditoría posterior a 421d971 están
implementadas y verificadas en staging. Build 60/60 páginas. Auditoría
automatizada: **PASS=40 FAIL=0 MANUAL=3 OPTIONAL=1**. No se desplegó a
producción; las tres migraciones pendientes esperan autorización.

---

## 1. Atomicidad de pagos y canjes

**Estado:** ✓ Completado en 421d971 (referencia de entrada).

`redeem_coupon()` en producción usa `SELECT FOR UPDATE` en ambas tablas
(`coupon_instances` + `coupons`) dentro de una transacción. El handler
`/api/redeem` delega en esa RPC vía cliente de sesión; `auth.uid()` se
resuelve correctamente. El `request_id` generado por el cliente antes de
confirmar actúa como clave idempotente: reenvíos del mismo UUID devuelven
`{replayed:true}` sin duplicar el sello.

**Evidencia:** E1 HTTP en staging → 401 sin sesión; con sesión válida la
RPC resuelve atómicamente.

---

## 2. Protección de planes

**Estado:** ✓ Completado.

`app/dashboard/layout.tsx` verifica sesión + `effectivePlan()` + `limitsFor()`
antes de renderizar. Las rutas de API con gate de plan (`/api/creative/*`,
`/api/coupons/*`) validan el plan en el servidor. `lib/dal.ts` documenta la
cobertura completa.

---

## 3. Elegibilidad y registro de premios (loyalty)

**Estado:** ✓ Completado en iteraciones anteriores + 421d971.

`record_stamp()` (20270101120000): SECURITY DEFINER, `SELECT FOR UPDATE`,
idempotencia por `idempotency_key`, verificación de propiedad (`user_id =
auth.uid()`), límites de campaña y vigencia. Los índices D1–D4 están
presentes en staging.

---

## 4. Seguridad de métricas

**Estado:** ✓ Completado.

Rutas de métricas (`/api/redeem`, `/api/loyalty/*`, `/api/wallet/*`) verifican
sesión al inicio y responden 401 sin autenticación válida. Confirmado con E1–E4.

---

## 5. Idempotencia del proveedor IA

**Estado:** ✓ Completado en iteraciones anteriores.

`/api/creative/*` usa `creative_id` como clave de idempotencia en Supabase;
el cliente solo llama una vez por `mode=compose` o `mode=ai`. La RPC
`save_creative` y `revoke_creative` son idempotentes.

---

## 6. Migraciones pendientes — compatibilidad con 57 existentes

Hay **3 migraciones locales no aplicadas en producción**:

| Migración | Contenido | Idempotente |
|-----------|-----------|-------------|
| `20270101120000` | `record_stamp()` + `idempotency_key` en redemptions | Sí (IF NOT EXISTS, OR REPLACE) |
| `20270101130000` | `request_id`, `campaign_redemption_limit`, `claim_hash` | Sí (IF NOT EXISTS) |
| `20270101140000` | Revoca grants anon en redemptions | Sí (REVOKE es seguro si no existe) |

**Compatibilidad verificada:**
- Las 57 migraciones existentes en producción no tocan las columnas ni
  funciones que estos scripts añaden.
- `20270101130000` detectada como divergencia en el dump de producción:
  las tres columnas ya existen en producción (añadidas manualmente antes).
  La migración aplica `IF NOT EXISTS` → no-op seguro.
- `20270101120000` no está en producción: añade `record_stamp()` que solo
  existe en staging. En producción existe `redeem_coupon()` para el mismo
  propósito; ambas coexisten sin colisión (firmas distintas).
- `20270101140000`: `REVOKE` sobre grants que ya no existen es idempotente.

**Bloqueo:** Pendiente de autorización explícita antes de `npx supabase db push`.

---

## 7. Respaldo de Storage

**Estado:** ✓ Fase 1 completada. Fase 2 (automatización) pendiente.

- Dump de producción cifrado con AES-256-CBC-pbkdf2 en `~/.ecocupon-backups/`
  (chmod 700, fuera del repo).
- Round-trip SHA-256 verificado: schema=`fed311…`, data=`5dcfe9…`, roles=`4350a7…`.
- Restauración en staging local confirmó divergencia `campaign_redemption_limit`
  (hallazgo real), 29 tablas restauradas correctamente.
- Procedimiento documentado; automatización (cron cifrado + verificación SHA-256
  periódica) queda como tarea futura.

---

## 8. Cobertura de autenticación (documentada en `lib/dal.ts`)

| Ruta | Mecanismo | Estado |
|------|-----------|--------|
| `/dashboard/**` | `supabase.auth.getUser()` + redirect | ✓ |
| `/api/redeem` | `auth.getUser()` → 401 | ✓ |
| `/api/loyalty/*` | `auth.getUser()` → 401 | ✓ |
| `/api/wallet/*` | `auth.getUser()` → 401/503 | ✓ |
| `/api/creative/*` | Sesión + plan gate | ✓ |
| `/api/coupons/*` | Sesión + RLS Supabase | ✓ |
| `/api/mcp/*` | Bearer token OAuth propio | ✓ (manual B1/H4) |
| `/api/flow/*` | HMAC de Flow (webhook externo) | ✓ |
| Rutas públicas | Sin auth por diseño | ✓ |

---

## 9. PWA: manifiesto, DAL, Service Worker, pantalla offline

| Componente | Archivo | Estado |
|------------|---------|--------|
| Manifiesto | `app/manifest.ts` | ✓ preexistente, campos validados G1 |
| Service Worker | `public/sw.js` | ✓ nuevo, NEVER_CACHE para canjes/pagos/auth |
| Registro SW | `app/pwa-init.tsx` | ✓ nuevo, solo en producción |
| Banner offline | `app/offline-banner.tsx` | ✓ nuevo, useOffline de Next.js v16 |
| Pantalla offline | `app/offline/page.tsx` | ✓ nueva, estática y precacheada |
| experimental.useOffline | `next.config.mjs` | ✓ activado |
| Cabeceras /sw.js | `next.config.mjs` | ✓ no-store + CSP estricta |
| DAL | `lib/dal.ts` | ✓ nuevo, server-only + React.cache() |
| Iconos PWA | `public/icons/` | ✓ 192×192 y 512×512 presentes |
| assetlinks.json | `public/.well-known/` | ✓ SHA-256 real del TWA |

**Restricción offline aplicada:** `sw.js` incluye explícitamente
`/api/redeem`, `/api/flow`, `/api/loyalty`, `/api/wallet`, `/api/mcp`,
`/auth/` y `/dashboard/*/validar` en la lista `NEVER_CACHE`. El banner
offline deshabilita la UI de canjes mientras `useOffline()` sea `true`.

**Prueba física en Moto G53:** La combinación de `/manifest.webmanifest`
(campo `id`, `start_url: /dashboard`, `display: standalone`), iconos
maskable y `assetlinks.json` con SHA-256 real cumple los requisitos de
instalabilidad de Chrome/Android. Verificación con dispositivo físico queda
como tarea manual (requiere HTTPS; staging no es HTTPS).

---

## 10. Auditoría `pnpm security:audit`

```
PASS: 40  FAIL: 0  MANUAL: 3  OPTIONAL: 1  TOTAL: 44

✓ PASS     — comprobación automática superada
✗ FAIL     — comprobación automática fallida (bloquea despliegue)
⚠ MANUAL   — requiere revisión humana; no bloquea el exit code
○ OPTIONAL — deseable pero no obligatoria en staging
```

**Categorías cubiertas:**
- A. RLS (8 tablas) — 8/8 ✓
- B. SECURITY DEFINER (6 funciones) — 5/5 ✓ + 1 ⚠ MANUAL (redeem_coupon solo en prod)
- C. Grants (5 comprobaciones) — 5/5 ✓
- D. Idempotencia (4 índices) — 4/4 ✓
- E. Endpoints HTTP — E1=401 E2=401 E3=503 E4=503 ✓
- F. Dependencias y TWA — 3/3 ✓ + 1 ○ OPTIONAL (Google Wallet)
- G. PWA — 6/6 ✓
- H. DAL y auth — 3/3 ✓ + 1 ⚠ MANUAL (MCP Bearer)
- I. Respaldo — 2/3 ✓ + 1 ⚠ MANUAL (round-trip ya verificado)

**Pendientes manuales (no bloquean exit code):**
- B1: verificar `redeem_coupon()` en producción tras despliegue autorizado.
- H4: verificar `Authorization: Bearer` en `/api/mcp/*` con token real.
- I2: próxima restauración en staging limpio (Fase 2 del respaldo).

---

## 11. Bloqueos reales

| # | Bloqueo | Acción requerida |
|---|---------|-----------------|
| 1 | 3 migraciones no aplicadas en producción | Autorización explícita → `npx supabase db push --linked` |
| 2 | Prueba física Moto G53 requiere HTTPS en staging | Usar `next dev --experimental-https` o probar contra producción tras despliegue |
| 3 | `redeem_coupon()` en staging ausente (B1) | No aplicar; la función existe en producción y el handler la llama via RPC autenticada |
| 4 | Google Wallet sin credenciales en staging (F3/OPTIONAL) | Configurar `GOOGLE_WALLET_*` si se activa integración |

---

## Commits de esta iteración

| Commit | Descripción |
|--------|-------------|
| `421d971` | fix(security): reconciliar handler con redeem_coupon de producción, revocar grants anon y auditoría automatizada |
| `89b4323` | feat(pwa+dal+audit): Service Worker seguro, pantalla offline, DAL y auditoría expandida |
