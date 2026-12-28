# Runbook — worker de video en el VPS con Dokploy

## Alcance y aislamiento

- Se reutiliza el VPS existente (Dokploy) y el worker ya desarrollado
  (`scripts/worker/creative-video.mjs`). No se contrata infraestructura nueva.
- Dos despliegues del mismo servicio, con claves `VIDEO_WORKER_KEY` distintas:
  - **worker-preview**: apunta a la URL de preview de Vercel y a la cola con
    `VIDEO_ENABLED=true` de preview. Es el único que ejecutan las pruebas.
  - **worker-producción**: apunta a `https://www.ecocupon.cl`. Arranca solo con
    `ECOCUPON_WORKER_ALLOW_PROD=1` (guard del worker) y decisión del titular.
- Las pruebas nunca consumen la cuota de producción (`VIDEO_MONTHLY_LIMIT` de
  preview es propio y bajo) ni procesan trabajos de clientes reales: los jobs de
  prueba se crean con la cuenta QA desde el preview.

## Imagen

`scripts/worker/Dockerfile` (Node 22 slim + FFmpeg + fuentes DejaVu) construye
la imagen desde la raíz del repo:

```
docker build -f scripts/worker/Dockerfile -t ecocupon-video-worker .
```

Entorno del contenedor:

| Variable | Obligatoria | Nota |
| --- | --- | --- |
| `ECOCUPON_URL` | sí | preview para pruebas; producción solo con guard |
| `VIDEO_WORKER_KEY` | sí | clave del entorno al que apunta |
| `WORKER_ID` | no | default `video-worker-dokploy` |
| `WORKER_ONCE` | no | `1` procesa un job y sale (cron/verificación) |

El worker no usa claves de Supabase: entrega el MP4 con
`POST /api/creative/video/:id/upload` autenticado con `VIDEO_WORKER_KEY` y el
servidor lo guarda con service role (la clave de servicio nunca sale del
servidor; la subida firmada anónima queda descartada por RLS del bucket).

En Dokploy: servicio tipo Docker con build del repo, políticas de reinicio
`unless-stopped`, healthcheck `GET /api/creative/video/heartbeat` no aplica
(outbound), latido automático del worker cada poll y `VIDEO_WORKER_ALIVE_SECONDS`
(180 s) en servidor. Recursos sugeridos: 1 vCPU, 1 GiB RAM, 2 GiB de disco libre
(los MP4 se escriben en `/tmp` del contenedor y se borran al terminar).

## Verificación funcional (por iteración)

1. Preview con `VIDEO_ENABLED=true` y clave de preview en Vercel.
2. Alta de job de video desde el panel con la cuenta QA (pestaña Video).
3. En el VPS: `docker run … WORKER_ONCE=1` contra preview y observar `PASS <job> <path>`.
4. Panel QA: estado `done`, descarga MP4 (attachment firmado) y reproducción en
   navegador (`/stream` redirige a URL firmada de 10 min).
5. La cuenta QA ve su MP4; otra cuenta no puede leer ese job (`owner_id` en
   `getVideoJob`).
