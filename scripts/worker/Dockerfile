# Worker de video Creative — EcoCupon.cl
#
# Imagen portable Node 22 + FFmpeg para ejecutar scripts/worker/creative-video.mjs
# en el VPS con Dokploy (o cualquier host Docker). No incluye credenciales: la
# configuración llega por entorno en el despliegue del servicio.
#
# Build (desde la raíz del repo):
#   docker build -f scripts/worker/Dockerfile -t ecocupon-video-worker .
#
# Ejecución (prueba aislada contra preview):
#   docker run --rm --name eco-video-worker-preview \
#     -e ECOCUPON_URL=$PREVIEW_URL \
#     -e VIDEO_WORKER_KEY=$PREVIEW_VIDEO_WORKER_KEY \
#     -e WORKER_ONCE=1 ecocupon-video-worker
#
# Producción solo con ECOCUPON_WORKER_ALLOW_PROD=1 y su clave propia.

FROM node:22-bookworm-slim

# FFmpeg para composición H.264 + fuentes DejaVu para el texto del overlay.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Dependencias del worker primero (capa cacheable).
COPY scripts/worker/package.json ./worker/package.json
RUN npm install --prefix ./worker --omit=dev

# Código del worker y recursos del repo que usa (fuente embebida en el SVG).
COPY scripts/worker/creative-video.mjs ./worker/creative-video.mjs
COPY assets/fonts/DejaVuSans-Bold.ttf ./assets/fonts/DejaVuSans-Bold.ttf

ENV NODE_ENV=production \
    WORKER_ID=video-worker-dokploy

CMD ["node", "worker/creative-video.mjs"]
