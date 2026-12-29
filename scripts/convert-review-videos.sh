#!/bin/bash
# Convierte los videos de evidencia de Playwright (WEBM) a MP4 H.264 con FFmpeg.
# Los archivos los genera Playwright en .hallmark/review-videos/ organizados
# en subdirectorios por test. Este script los busca recursivamente, los nombra
# con el spec de origen y calcula los SHA-256.
#
# Uso:
#   bash scripts/convert-review-videos.sh
#
# Prerequisitos: ffmpeg en el PATH.
# Output: .hallmark/review-videos/{01,02,03}-*.mp4 + sha256-review-videos.txt

set -euo pipefail

REVIEW_DIR=".hallmark/review-videos"
HASH_FILE="${REVIEW_DIR}/sha256-review-videos.txt"

if ! command -v ffmpeg &>/dev/null; then
  echo "❌ ffmpeg no encontrado. Instala con: brew install ffmpeg"
  exit 1
fi

mkdir -p "${REVIEW_DIR}"
> "${HASH_FILE}"

echo "Buscando videos WEBM en ${REVIEW_DIR}/"
found=0

# Playwright crea los WEBM en subdirectorios: <REVIEW_DIR>/<test-title>/video.webm
# El nombre del directorio contiene el título del test (con caracteres seguros).
while IFS= read -r -d '' WEBM; do
  PARENT="$(dirname "$WEBM")"
  DIR_NAME="$(basename "$PARENT")"

  # Extraer el número del spec (01, 02, 03) del nombre del test/directorio
  if [[ "$DIR_NAME" =~ ^0[123] ]]; then
    PREFIX="${DIR_NAME:0:2}"
  elif [[ "$DIR_NAME" =~ instagram-basic ]]; then
    PREFIX="01"
  elif [[ "$DIR_NAME" =~ instagram-publish ]]; then
    PREFIX="02"
  elif [[ "$DIR_NAME" =~ instagram-insights ]]; then
    PREFIX="03"
  else
    PREFIX="$(echo "$DIR_NAME" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9-]/-/g' | cut -c1-30)"
  fi

  DEST_NAME="${PREFIX}-${DIR_NAME:0:40}.mp4"
  MP4="${REVIEW_DIR}/${DEST_NAME}"

  echo "  ${WEBM}"
  echo "  → ${MP4}"
  ffmpeg -y -i "$WEBM" \
    -c:v libx264 -preset slow -crf 22 \
    -c:a aac -b:a 128k \
    -movflags +faststart \
    -pix_fmt yuv420p \
    "$MP4" 2>&1 | grep -E "Output|frame|time|error|warning" | tail -3 || true

  if [ -f "$MP4" ]; then
    SHA=$(shasum -a 256 "$MP4" | awk '{print $1}')
    echo "${SHA}  ${DEST_NAME}" >> "${HASH_FILE}"
    echo "  SHA-256: ${SHA}"
    found=$((found + 1))
  else
    echo "  ❌ Conversión fallida"
  fi
done < <(find "${REVIEW_DIR}" -name "video.webm" -print0 2>/dev/null)

if [ "$found" -eq 0 ]; then
  echo ""
  echo "⚠️  No se encontraron archivos video.webm en ${REVIEW_DIR}/"
  echo "    Ejecuta primero los specs de Playwright:"
  echo ""
  echo "    E2E_ALLOW_PROD=1 \\"
  echo "    PLAYWRIGHT_BASE_URL=https://ecocupon-6ksr7wc5g-ecocupon.vercel.app \\"
  echo "    E2E_USER_EMAIL=... \\"
  echo "    E2E_USER_PASSWORD=... \\"
  echo "    META_ACCESS_TOKEN_REVIEW=... \\"
  echo "    npx playwright test --project=meta-review --reporter=list"
  exit 1
fi

echo ""
echo "✅ ${found} video(s) convertidos"
echo "Hashes en ${HASH_FILE}:"
cat "${HASH_FILE}"
