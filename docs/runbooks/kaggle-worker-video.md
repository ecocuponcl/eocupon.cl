# Worker de video en Kaggle · estado real y operación

Estado a 2026-12-26: **experimental**. EcoCupon.cl funciona con Kaggle
completamente apagado: sin worker no se aceptan trabajos de video y los
controles de video permanecen ocultos hasta que exista una prueba real
aprobada.

## Notebook tracked

`kaggle/wan2-2-ti2v-5b-kaggle-p100.ipynb` (antes sin trackear en la raíz).
Versión sanitizada: sin outputs, sin `execution_count`, y sin la clave
`kaggle` de metadatos (acelerador, docker image, dataSources). No contiene
tokens, secretos ni resultados de ejecución.

## Qué modelos usa y qué genera

- Modelo: **Wan 2.2 TI2V-5B** (texto-a-video e imagen-a-video) de Alibaba.
- Motor: **Wan2GP** (`wgp.py`) con perfil de descarga de VRAM 4, atención
  SDPA forzada (P100 Pascal no soporta Sage/Flash) y cuantización int8 del
  transformer.
- Genera **solo video** (MP4 hasta 720p). No genera imágenes: la composición
  gráfica del producto es local con Sharp y no depende de este notebook.
- Descarga automática de pesos desde el propio WanGP al seleccionar el modelo
  en su interfaz Gradio.

## Dependencias

- `git clone https://github.com/DeepBeepMeep/Wan2GP.git` +
  `pip install -r Wan2GP/requirements.txt mmgp gradio`.
- Entorno Kaggle P100 GPU con internet activado y 29 GB de RAM.

## Comunicación notebook ↔ cola ↔ almacenamiento

El notebook por sí solo **no** consume la cola: expone la UI de WanGP. La
integración con la cola de Supabase (`video_jobs`) vive en
`kaggle/wan_worker.py`, pensado para el notebook T4×2 original
(`smarteros/wan2-2-ti2v-5b-text-image-to-video-720p`) cuyo entorno contiene
`/kaggle/working/Wan2.2/generate.py` y los pesos `Wan2.2-TI2V-5B`.

Flujo del worker:

1. `POST /api/creative/video/heartbeat` — latido del worker (cada 60 s).
2. `GET /api/creative/video/next` — toma el siguiente job `queued` y lo
   marca `running`; también renueva el latido.
3. Motor detectado (`generate.py` o `wgp.py --process`) — video base.
4. `ffmpeg` — superpone marca, oferta y QR del cupón (`kaggle/wan_worker.py`).
5. Subida del MP4 a Supabase Storage (bucket `creative-private`) mediante la
   URL de subida firmada entregada junto al job; sin `service_role`.
6. `POST /api/creative/video/:id/done|fail` — cierra el job.

### Compatibilidad adaptada, pendiente de ejecución GPU real

La iteración 02.1 añadió detección de `wgp.py` y `generate.py`, además de una cola JSON para el modo headless de Wan2GP. La iteración 02.2 verificó por pruebas simuladas el preflight y latido inicial, pero **no validó la invocación del modelo en una P100**. Las estructuras de cola y argumentos aún deben contrastarse con la versión instalada y un MP4 de prueba real. No se contrató infraestructura alternativa.

## Heartbeat

- Tabla `video_worker_heartbeats` (migración
  `20261226120000_video_worker_heartbeat.sql`).
- `video_worker_alive_v1(max_age_seconds)` considera vivo a un worker con
  latido menor a 180 s.
- `reserve_video_job_v1` rechaza con 503 la creación cuando no hay worker
  vivo: nunca quedan jobs pendientes indefinidamente.
- `sweep_stale_video_jobs_v1` marca `failed` los jobs `running` sin reportes
  por más de 2 h y los `queued` con más de 30 min.

## Arrancar, detener y verificar

Arrancar exclusivamente en staging aislado siguiendo [la celda revisada](../../kaggle/notebook_cell_worker.py). No usar dominio, clave u host de producción; un preview no garantiza una base aislada. No insertar jobs mediante SQL. Copiar el worker del mismo commit y configurar los secretos de staging en Kaggle.

```bash
# Ejecuta como máximo un job y espera hasta 300 s por el primero.
python wan_worker.py --wait-seconds 300 --poll-interval 10
```

Detener: interrumpir la celda; al perderse los latidos, el servidor deja de
aceptar trabajos y los barridos liberan lo pendiente.

Verificar desde el servidor:

```sql
select worker_id, last_seen from public.video_worker_heartbeats;
select status, count(*) from public.video_jobs group by status;
```

Y por HTTP (requiere VIDEO_WORKER_KEY): un POST válido a
`/api/creative/video/heartbeat` responde `{"ok":true}`.

## Relevancia comercial y condiciones de uso

Kaggle se usa solo como entorno experimental y de validación, independiente
de producción. Revisar las condiciones de uso vigentes de Kaggle antes de
cualquier procesamiento comercial con este notebook; el uso masivo o
automatizado del GPU gratuito puede violarlas. El producto no depende de
Kaggle: video deshabilitado (`VIDEO_ENABLED=false`) hasta una prueba real
aprobada con costo, duración y resultado registrados.
