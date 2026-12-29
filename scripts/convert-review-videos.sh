#!/bin/bash
# Convierte los videos de evidencia de Playwright (webm) a MP4 H.264 con FFmpeg.
# Uso: bash scripts/convert-review-videos.sh [--dir .hallmark/shots]
#
# Los archivos de entrada son los videos grabados por Playwright al ejecutar
# los specs e2e/meta-review/0{1,2,3}-*.spec.ts
# Los MP4 de salida se dejan en el mismo directorio.

set -euo pipefail
DIR="${1:-.hallmark/shots}"
HASH_FILE="${DIR}/sha256-review-videos.txt"

if ! command -v ffmpeg &>/dev/null; then
  echo "❌ ffmpeg no encontrado. Instala con: brew install ffmpeg"
  exit 1
fi

echo "Convirtiendo videos de evidencia en ${DIR}/"
> "${HASH_FILE}"

for WEBM in "${DIR}"/*.webm; do
  [ -f "$WEBM" ] || continue
  BASE="$(basename "$WEBM" .webm)"
  MP4="${DIR}/${BASE}.mp4"
  echo "  ${WEBM} → ${MP4}"
  ffmpeg -y -i "$WEBM" \
    -c:v libx264 -preset slow -crf 22 \
    -c:a aac -b:a 128k \
    -movflags +faststart \
    -pix_fmt yuv420p \
    "$MP4" 2>&1 | tail -3
  SHA=$(shasum -a 256 "$MP4" | awk '{print $1}')
  echo "${SHA}  ${BASE}.mp4" >> "${HASH_FILE}"
  echo "  SHA-256: ${SHA}"
done

echo ""
echo "Hashes guardados en ${HASH_FILE}"
cat "${HASH_FILE}"
