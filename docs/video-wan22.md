# Video Wan 2.2 · Guía de integración

## Qué se implementó

| Componente | Archivo | Estado |
|---|---|---|
| Migración SQL (tabla `video_jobs`) | `supabase/migrations/20261222100000_video_jobs.sql` | ✅ Listo |
| Reservas y límites de video | `supabase/migrations/20261225123000_video_reservations.sql` | ✅ Listo |
| Heartbeat del worker | `supabase/migrations/20261226120000_video_worker_heartbeat.sql` | ✅ Listo |
| Servicio de jobs | `lib/creative/video-jobs.ts` | ✅ Listo |
| API de video | `app/api/creative/video/[[...path]]/route.ts` | ✅ Listo |
| Worker del notebook | `kaggle/wan_worker.py` | ✅ Listo |
| Celda adicional del notebook | `kaggle/notebook_cell_worker.py` | ✅ Listo |
| Panel de UI (componente) | `components/creative-video.tsx` | ✅ Listo |
| Tab de video en Creative | `components/creative.tsx` | ✅ Integrado |
| Variables de entorno | `.env.local` | ✅ Plantilla añadida |
| Build de producción | `npx next build` | ✅ Sin errores |

## Arquitectura

```
Usuario → Creative (tab Video)
  → POST /api/creative/video  (crea job, status=queued)
  ← { jobId }
  
  → GET /api/creative/video/:jobId  (polling cada 8s)
  ← { status, hasVideo }

Notebook Kaggle (wan_worker.py)
  → POST /api/creative/video/heartbeat (latido cada 60 s)
  → GET /api/creative/video/next    (toma job, status=running)
  ← { job, image_b64, upload }
  
  → python generate.py --task ti2v-5B ...  (Wan 2.2 TI2V)
  → ffmpeg overlay (QR del cupón + texto)
  → supabase.storage.upload(mp4)
  → POST /api/creative/video/:id/done  (status=done)
  
Usuario → GET /api/creative/video/:id/stream
  ← redirect a Supabase signed URL (10 min)
  → reproduce o descarga MP4
```

## Puesta en marcha

### 1. Aplicar la migración SQL

Aplicar mediante el flujo habitual de migraciones (entorno de pruebas primero):

```sql
-- supabase/migrations/20261222100000_video_jobs.sql
-- supabase/migrations/20261225123000_video_reservations.sql
```

### 2. Generar la `VIDEO_WORKER_KEY`

```bash
openssl rand -hex 32
```

Copiarla en:
- `.env.local` (desarrollo) → `VIDEO_WORKER_KEY=<valor>`
- Variables de entorno de Vercel (producción) → `VIDEO_WORKER_KEY=<valor>`
- Secretos de Kaggle → nombre: `VIDEO_WORKER_KEY`, valor: `<valor>`

### 3. Activar el feature flag solo tras aplicar ambas migraciones y verificar el worker

```bash
# .env.local y Vercel env vars
VIDEO_ENABLED=true
NEXT_PUBLIC_VIDEO_ENABLED=true
VIDEO_MONTHLY_LIMIT=1
```

### 4. Configurar secretos en Kaggle

En el notebook `smarteros/wan2-2-ti2v-5b-text-image-to-video-720p`:
Ir a Settings > Secrets y añadir:

| Nombre | Valor |
|---|---|
| `ECOCUPON_API_URL` | `https://www.ecocupon.cl` |
| `VIDEO_WORKER_KEY` | (igual que el servidor) |
| `SUPABASE_URL` | (igual que `NEXT_PUBLIC_SUPABASE_URL`) |
| `SUPABASE_PUBLISHABLE_KEY` | (igual que `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) |

### 5. Añadir la celda del worker al notebook

Pegar el contenido de `kaggle/notebook_cell_worker.py` como celda nueva al **final** del notebook. No modifica ninguna celda existente.

Alternativamente: copiar `kaggle/wan_worker.py` manualmente al output del notebook como `/kaggle/working/wan_worker.py` y ejecutar:

```python
%run /kaggle/working/wan_worker.py
```

o con bucle:

```python
%run /kaggle/working/wan_worker.py --loop --poll-interval 30
```

### 6. Generar el video de prueba

1. Abrir el dashboard → un cupón → "Crear publicidad con IA"
2. Ir al tab "Video · Wan 2.2"
3. Escribir un prompt: `Producto sobre fondo moderno, iluminación cálida, movimiento suave, 720p cinematic`
4. (Opcional) subir una foto del producto
5. Pulsar "Generar video · Wan 2.2"
6. La UI muestra el estado (en cola → generando → listo) y actualiza cada 8 s
7. En el notebook: ejecutar la celda del worker
8. Cuando el notebook termina, la UI muestra el reproductor de video y el enlace de descarga

## Parámetros de generación

| Parámetro | Valor por defecto | Descripción |
|---|---|---|
| `size` | `1280*704` | Resolución del video (720p widescreen) |
| `num_frames` | `65` | Frames (~2.7 s a 24 fps) |
| `fps` | `24` | Frames por segundo del MP4 final |

Se pueden pasar en el cuerpo del POST como `params`:

```json
{
  "prompt": "...",
  "couponId": "...",
  "params": { "size": "1280*704", "num_frames": 97, "fps": 24 }
}
```

## GPU y tiempo estimado

El notebook usa T4×2 (30 GB VRAM total). Con `--offload_model True --t5_cpu`:
- Generación: 3–8 min para 65 frames a 1280×704
- Composición ffmpeg: <30 s
- Subida a Supabase: depende del tamaño del MP4 (~50–150 MB)

## Lo que no se tocó

- Sistema de imágenes existente: sin cambios en `lib/creative/service.ts` ni `lib/creative/renderer.ts`
- Tablas de base de datos existentes: sin cambios
- Planes, precios, integraciones: sin cambios
- El notebook de Kaggle: solo se añade una celda; las celdas de instalación y generación existentes no se modifican

El notebook usa un token de subida de duración limitada al archivo del trabajo; no necesita `service_role`. La cuota mensual debe ser entre 1 y 10 por comercio. No se ha probado la generación Wan en producción con este cambio.

## Estado actual (iteración 02)

- **Video deshabilitado**: `VIDEO_ENABLED=false` y `NEXT_PUBLIC_VIDEO_ENABLED=false` hasta una prueba real aprobada. Sin latidos de worker recientes, `reserve_video_job_v1` rechaza nuevos trabajos con 503 y `sweep_stale_video_jobs_v1` libera los huérfanos.
- Notebook trackeado y sanitizado en `kaggle/wan2-2-ti2v-5b-kaggle-p100.ipynb`. Usa WanGP (UI Gradio) en P100, no el árbol `Wan2.2/generate.py` que requiere `wan_worker.py`: esa incompatibilidad y el runbook operativo completo están en `docs/runbooks/kaggle-worker-video.md`.
