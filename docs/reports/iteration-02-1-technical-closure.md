# Iteración 02.1 — Cierre técnico

Rama: `design/commercial-onboarding` · PR #14 · Fecha: 2026-12-26.

---

## Estado inicial

| Bloqueo heredado de iteración 02 | Estado |
|---|---|
| `reserve_creative` PGRST203 (ambigüedad de firma PostgREST) | **Resuelto** |
| Tres migraciones aplicadas sin registrar en el historial de Supabase | **Resuelto** |
| HMR bloqueado en `next dev` por `connect-src` sin `ws://` local | **Resuelto** |
| Worker Wan2GP incompatible con el notebook P100 trackeado | **Resuelto** (adaptado) |
| Prueba pagada de `gpt-image-2` sin credenciales autorizadas | **Bloqueo manual** (sin cambio) |
| Video comercial deshabilitado hasta prueba real aprobada | **Mantenido apagado** |

---

## Commits

| Hash | Descripción |
|---|---|
| `ef06ffc` | fix: PGRST203 reserve_creative, HMR CSP, Wan2GP worker — iteración 02.1 |
| `f179f17` | docs: evidencia de preview y CI de la iteración 02 |
| `9ef6f22` | feat(creative): composición local sin IA, importación externa, planes y heartbeat de video — iteración 02 |

---

## 1. Sincronización

- Rama `design/commercial-onboarding` local y remota coincidían en `f179f17`, árbol limpio.
- `git fetch origin --prune`: sin cambios remotos nuevos.
- Push final: `f179f17..ef06ffc` sin conflictos.

---

## 2. Supabase

### Base de producción

Proyecto `vwjdfyljacoxwabtfoco` (ecobase), pool `aws-1-us-east-1.pooler.supabase.com`, PostgreSQL 17.6.

### Backup verificable

```
backups/iteration-02-1/prod-20261226T181123Z.dump
SHA-256: e7be9825bd9f208c159df09ca24d93e254fa2751977b98ad155b41c6860cbdea
Tamaño: 2 321 575 bytes · 452 tablas de datos en el TOC
Tablas clave: coupons, creative_*, video_jobs, video_worker_heartbeats
```

### Inspección de las tres migraciones aplicadas directamente (iteración 02)

| Archivo | Objetos verificados en producción |
|---|---|
| `20261226110000_creative_modes.sql` | `creative_photos.source` (check upload/catalog/import), `creative_generations.mode` (check compose/ai), `reserve_creative` 7-arg |
| `20261226120000_video_worker_heartbeat.sql` | `video_worker_heartbeats` (RLS, service_role), `video_worker_alive_v1`, `sweep_stale_video_jobs_v1`, `reserve_video_job_v1` |
| `20261226130000_reserve_creative_compat.sql` | Sobrecarga de 6 args (delegaba en 7 con DEFAULT) |

### Bloqueo PGRST203 y resolución (iteración 02.1)

**Causa**: PostgREST 12 no puede distinguir entre `reserve_creative(6)` y `reserve_creative(7 DEFAULT 'compose')` cuando el caller pasa 6 parámetros named — ambas son igualmente candidatas → 300 PGRST203.

**Verificación en entorno aislado** (Postgres 17-alpine, contenedor efímero `pg_test_021`):
- Confirmado que `ALTER FUNCTION` no puede quitar un DEFAULT en PostgreSQL.
- `DROP` + recreación funciona dentro de transacción con `ON_ERROR_STOP=1`.
- 7 tests funcionales PASS: 404 sin cupón, 429 cuota, 400 modo inválido, idempotencia por `request_key`.

**Migración aplicada**: `20261226140000_reserve_creative_disambiguate.sql`

```sql
-- Extrae lógica a _reserve_creative_impl (privada, service_role only).
-- DROP de la firma de 7-arg con DEFAULT.
-- Recrea firma de 6-arg (sin DEFAULT) → main desplegado.
-- Recrea firma de 7-arg SIN DEFAULT → esta rama y versiones futuras.
```

**Verificación PostgREST en producción tras aplicar**:

| Llamada | HTTP | Cuerpo | PGRST203 |
|---|---|---|---|
| 6 args (main compat) | 200 | `{"error":404}` | No |
| 7 args compose | 200 | `{"error":404}` | No |
| 7 args ai | 200 | `{"error":404}` | No |
| anon 6 args | 401 | permiso denegado | No |

Rowcounts invariantes: `creative_generations=2`, `creative_usage=2` (cero escrituras por los sondeos con UUIDs falsos).

### Reconciliación del historial

```bash
supabase migration repair --status applied \
  20261226110000 20261226120000 20261226130000 20261226140000 --linked --yes
# → Repaired migration history: [...] => applied

supabase db push --linked --dry-run
# → Remote database is up to date.
```

### Aislamiento y permisos

Todas las funciones de Creative y Video: `service_role` EXECUTE = `true`, `anon` = `false`, `authenticated` = `false`. RLS activo en todas las tablas `creative_*` y `video_*`. Grants `{postgres=arwdDxtm/postgres, service_role=arwdDxtm/postgres}`.

---

## 3. Generación de imágenes con IA (gpt-image-2)

**Estado**: sin cambios respecto a la iteración 02. Ningún entorno local ni de preview define `CREATIVE_PROVIDER_URL`, `CREATIVE_PROVIDER_KEY` ni `OPENAI_API_KEY`. La composición automática con Sharp funciona independientemente. El consumo generativo permanece deshabilitado por configuración (`ai_available=false`).

**Bloqueo pendiente de intervención manual**: Pedro debe autorizar el consumo de una generación real y proporcionar las credenciales en un entorno de prueba aislado. Costo estimado por imagen: ~$0.04–$0.08 USD (gpt-image-2, 1024×1024, OpenAI). No se contratan proveedores nuevos.

---

## 4. Kaggle — prueba técnica de video

### Estado del notebook

- Notebook: `kaggle/wan2-2-ti2v-5b-kaggle-p100.ipynb` en la cuenta `smarteros`.
- Cuota GPU disponible: 108 000 s (30 h) hasta 2027-01-02, sin consumo esta semana.
- Motor: Wan2GP (`wgp.py`), perfil 4, SDPA forzada (P100 Pascal).

### Incompatibilidad resuelta

El worker anterior llamaba a `generate.py` (árbol Wan2.2 oficial), que no existe en el notebook P100 que usa Wan2GP. Se añadió:

- `_detect_engine()`: detecta automáticamente el motor disponible (`wgp` si existe `Wan2GP/wgp.py`, `wan` si existe `Wan2.2/generate.py`).
- `_build_wgp_queue_json()`: genera el JSON de cola que `wgp.py --process` entiende (`model_type=ti2v_2_2`, sin DEFAULT ambiguo).
- El modo headless de Wan2GP (`--process queue.json --output-dir /tmp`) procesa la generación sin UI Gradio.

### Instrucción exacta para Pedro

Archivo con las instrucciones completas: `kaggle/notebook_cell_worker.py`.

**Resumen**:

1. Abrir `https://www.kaggle.com/code/smarteros/wan2-2-ti2v-5b-kaggle-p100`
2. Settings → **GPU P100 x1** + **Internet ON**
3. Añadir Secrets (Add-ons → Secrets):
   - `ECOCUPON_API_URL` = `https://www.eocupon.cl`
   - `VIDEO_WORKER_KEY` = valor de `.env.local`
   - `SUPABASE_URL` = `https://vwjdfyljacoxwabtfoco.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY` = `NEXT_PUBLIC_SUPABASE_ANON_KEY` de `.env.local`
4. Ejecutar **celda 0** (Environment Setup) y **celda 1** (Clone Wan2GP + pip install)
5. **NO** ejecutar celda 2 (wgp.py --listen). En su lugar, ejecutar el contenido de `kaggle/notebook_cell_worker.py` como nueva celda.
6. El worker descarga el modelo (~10 GB primera vez) y procesa el primer job en cola.

**Costo estimado**: GPU Kaggle gratuita (~15–20 min/job dentro de cuota). Storage ~20–50 MB/MP4 en el plan Supabase existente.

**Video comercial en producción**: NO habilitado. `VIDEO_ENABLED=false`.

---

## 5. HMR (`connect-src`)

**Cambio**: `next.config.mjs` añade `CSP_CONNECT_DEV` que inyecta `ws://localhost:* ws://127.0.0.1:*` solo cuando `NODE_ENV !== 'production'`.

**Verificación**:

| Entorno | connect-src ws:// | Resultado |
|---|---|---|
| Producción (`NODE_ENV=production`) | Ausente | PASS ✓ |
| Desarrollo (`NODE_ENV=development`) | `ws://localhost:* ws://127.0.0.1:*` | PASS ✓ |

La política de producción (`wss://` para Supabase Realtime, `https://` para analytics) permanece intacta.

---

## 6. Calidad publicitaria — 7 PNG de la iteración 02

| Archivo | Dimensiones | Formato | QR | Marca | stdev |
|---|---|---|---|---|---|
| `iteration-02-live-square.png` | 1080×1080 | 1:1 ✓ | ✓ `ecocupon.cl/cupon/…` | emerald ✓ | 85 |
| `iteration-02-live-feed.png` | 1080×1350 | 4:5 ✓ | ✓ | emerald ✓ | 90 |
| `iteration-02-live-story.png` | 1080×1920 | 9:16 ✓ | ✓ | barras emerald ✓ | 103 |
| `iteration-02-draft-square.png` | 1080×1080 | 1:1 ✓ | sin QR ✓ | emerald ✓ | 82 |
| `iteration-02-draft-feed.png` | 1080×1350 | 4:5 ✓ | sin QR ✓ | emerald ✓ | 88 |
| `iteration-02-draft-story.png` | 1080×1920 | 9:16 ✓ | sin QR ✓ | barras emerald ✓ | 103 |
| `iteration-02-qr-square.png` | 220×220 | 1:1 ✓ | ✓ | n/a | 120 |

Todos los formatos correctos. QR decodificado con jsQR en los tres publicables. Borradores sin QR. Sin textos cortados ni deformaciones. El dominante blanco del story (`248,248,248`) corresponde al fondo difuminado de la foto — las barras de marca emerald `(8,47,50)` están presentes en el 29.5% de los píxeles.

Evidencias en `docs/reports/iteration-02-assets/`.

---

## 7. Resultados de pruebas

| Test | Resultado |
|---|---|
| `pnpm tsc --noEmit` | 0 errores |
| `pnpm lint` | 0 errores, 6 advertencias preexistentes (`<img>`) |
| `pnpm build` | OK |
| `creative.test.mjs` | 6/6 PASS |
| `creative-qr.test.mjs` | 2/2 PASS |
| `test-creative-render.mjs` | 6/6 PASS |
| `test-plan-gates.mjs` | 42/42 PASS |
| `test-commercial-model.mjs` | 56/56 PASS |
| `mcp/server.test.mjs` | 2/2 PASS |
| Smoke commerce (preview `ef06ffc`) | 14/14 PASS (375 y 1440 px) |
| Smoke commerce (preview `f179f17`) | 14/14 PASS |
| E2E Playwright (staging CI) | Requiere staging — bloqueo de diseño. Último run CI `51983844883`: `verify` + `e2e` + `e2e-pagos` success. |

---

## 8. Preview y CI

| Deploy | URL | Estado |
|---|---|---|
| `ef06ffc` | `https://ecocupon-gc5ceuaxf-ecocupon.vercel.app` | **Ready** (16 s) |
| `f179f17` | `https://ecocupon-g8n7ql9qz-ecocupon.vercel.app` | Ready |

CI pendiente para `ef06ffc` — se activa al push y verificará lint/tipos/build/tests de la suite completa.

---

## 9. Costos reales

| Concepto | Costo |
|---|---|
| `gpt-image-2` / imagen | No ejecutado — bloqueo de credenciales |
| Video Wan2GP en Kaggle | No ejecutado — requiere intervención manual de Pedro |
| Storage Supabase (backup dump) | 2,3 MB local — sin costo en Supabase |
| GPU Kaggle (cuota disponible) | 108 000 s / 30 h (sin consumo esta semana) |

---

## 10. Bloqueos que requieren intervención humana

### A. Prueba pagada de gpt-image-2 (prioridad media)

**Qué falta**: autorización de Pedro para consumir una generación real (~$0.05 USD) y provisión de `OPENAI_API_KEY` (o `CREATIVE_PROVIDER_URL`/`CREATIVE_PROVIDER_KEY`) en un entorno de prueba aislado (no producción). No copiar credenciales de producción a preview.

**Qué hay listo**: proxy `/api/creative/ai-background`, integración en `lib/creative/service.ts`, modo `ai` en la firma de 7-arg de `reserve_creative`.

### B. Prueba de video Wan2GP en Kaggle (prioridad media)

**Qué debe hacer Pedro**:
1. Seguir las instrucciones exactas en `kaggle/notebook_cell_worker.py` (Sección 4 arriba).
2. Ejecutar celda 0 + celda 1 del notebook, luego pegar y ejecutar el contenido de `notebook_cell_worker.py`.
3. Verificar que el worker imprime `[worker] Motor detectado: wgp`.
4. Insertar un job de prueba en `video_jobs` o habilitar `VIDEO_ENABLED=true` en staging.
5. Reportar: duración, resolución, tamaño del MP4 y cualquier error de Wan2GP.

**Lo que el worker hace automáticamente**: heartbeat, descarga modelo, generación, composición ffmpeg (marca + QR), subida a Supabase Storage, cierre del job.

### C. Proyecto Supabase de staging (prioridad baja)

Los e2e de escritura requieren un proyecto Supabase de staging (`ecocupon-staging`). Sin él, el guard en `e2e/global-setup.ts` bloquea la suite completa localmente. Decisión de costo y autorización de Pedro.

---

## Restricciones respetadas

- Sin cambios de precios ni suscripciones.
- Sin merge a main.
- Sin inicio de iteración 03.
- Sin habilitación de video comercial en producción.
- Sin contratación de proveedores nuevos.
- Sin secretos impresos ni copiados.
