#!/usr/bin/env python3
"""
Wan 2.2 Worker para Ecocupon Creative.

Este script se ejecuta en el notebook existente de Kaggle:
  smarteros/wan2-2-ti2v-5b-text-image-to-video-720p

No reinstala ni reemplaza nada. Usa el generate.py y los pesos
ya presentes en /kaggle/working/Wan2.2 y /kaggle/working/Wan2.2-TI2V-5B.

Flujo:
  1. Llama a GET /api/creative/video/next para tomar el siguiente job.
  2. Genera el video con generate.py (TI2V o T2V según haya imagen).
  3. Superpone texto del cupón y QR con ffmpeg (composición del anuncio).
  4. Sube el MP4 a Supabase Storage (bucket creative-private).
  5. Llama a POST /api/creative/video/:id/done o /fail.
  6. Repite hasta que no haya más jobs.

Dependencias ya presentes en el notebook:
  - subprocess, os, sys, base64, json, time, tempfile, pathlib
  - requests  (pip install -q requests si falta)
  - qrcode    (pip install -q qrcode[pil] si falta)
  - supabase  (pip install -q supabase si falta)
  - Pillow    (incluido con imageio-ffmpeg entorno)

Variables de entorno requeridas (configurar como Secrets en Kaggle):
  ECOCUPON_API_URL     https://eocupon.cl  (sin trailing slash)
  VIDEO_WORKER_KEY     clave compartida con el servidor
  SUPABASE_URL         URL del proyecto Supabase
  SUPABASE_SERVICE_KEY service_role key de Supabase

Uso:
  python wan_worker.py           # ejecuta una ronda y sale
  python wan_worker.py --loop    # bucle hasta que no haya jobs
"""

import argparse
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

try:
    import requests
except ImportError:
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "requests"])
    import requests

try:
    import qrcode
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "qrcode[pil]"])
    import qrcode
    from PIL import Image, ImageDraw, ImageFont

try:
    from supabase import create_client
except ImportError:
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "supabase"])
    from supabase import create_client

# ── Configuración ──────────────────────────────────────────────────────────────

API_URL       = os.environ["ECOCUPON_API_URL"].rstrip("/")
WORKER_KEY    = os.environ["VIDEO_WORKER_KEY"]
SUPABASE_URL  = os.environ["SUPABASE_URL"]
SUPABASE_KEY  = os.environ["SUPABASE_SERVICE_KEY"]
WORKER_ID     = os.environ.get("KAGGLE_KERNEL_RUN_TYPE", "kaggle-t4-" + str(os.getpid()))

WAN_DIR  = Path("/kaggle/working/Wan2.2")
CKPT_DIR = Path("/kaggle/working/Wan2.2-TI2V-5B")

# ── Supabase ───────────────────────────────────────────────────────────────────

supabase = create_client(SUPABASE_URL, SUPABASE_KEY)
BUCKET = "creative-private"

# ── Helpers ────────────────────────────────────────────────────────────────────

def api_headers() -> dict:
    return {
        "Authorization": f"Bearer {WORKER_KEY}",
        "x-worker-id": WORKER_ID,
        "Content-Type": "application/json",
    }

def claim_job() -> dict | None:
    """Obtiene el siguiente job en cola. Devuelve None si no hay."""
    r = requests.get(f"{API_URL}/api/creative/video/next", headers=api_headers(), timeout=30)
    if r.status_code == 204:
        return None
    r.raise_for_status()
    data = r.json()
    return data.get("job") and {**data["job"], "image_b64": data.get("image_b64")}

def report_done(job_id: str, video_path: str):
    r = requests.post(
        f"{API_URL}/api/creative/video/{job_id}/done",
        headers=api_headers(),
        json={"videoPath": video_path},
        timeout=30,
    )
    r.raise_for_status()

def report_fail(job_id: str, error: str):
    try:
        requests.post(
            f"{API_URL}/api/creative/video/{job_id}/fail",
            headers=api_headers(),
            json={"error": error[:400]},
            timeout=30,
        )
    except Exception as e:
        print(f"[warn] No se pudo reportar fallo del job {job_id}: {e}")

# ── Generación de video ────────────────────────────────────────────────────────

def generate_video(prompt: str, image_path: str | None, params: dict, out_path: str) -> None:
    """Llama a generate.py del notebook existente. No instala ni modifica nada."""
    size       = params.get("size", "1280*704")
    num_frames = str(params.get("num_frames", 65))

    cmd = [
        sys.executable, "generate.py",
        "--task",               "ti2v-5B",
        "--size",               size,
        "--ckpt_dir",           str(CKPT_DIR),
        "--offload_model",      "True",
        "--convert_model_dtype",
        "--t5_cpu",
        "--num_frames",         num_frames,
        "--prompt",             prompt,
        "--save_file",          out_path,
    ]
    if image_path:
        cmd += ["--image", image_path]

    print(f"[wan] Ejecutando: {' '.join(cmd[:6])} ...", flush=True)
    result = subprocess.run(cmd, cwd=str(WAN_DIR), capture_output=False, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"generate.py terminó con código {result.returncode}")
    if not Path(out_path).exists():
        raise RuntimeError(f"generate.py no produjo el archivo: {out_path}")

# ── Composición del anuncio (texto + QR del cupón) ───────────────────────────

def compose_ad(raw_mp4: str, job: dict, out_mp4: str) -> None:
    """
    Superpone en el video:
      - Nombre del negocio y descuento (texto)
      - QR del cupón (esquina inferior derecha)

    Usa ffmpeg + drawtext + overlay con una imagen PNG temporal del QR.
    Si ffmpeg falla, copia el video sin composición y registra la advertencia.
    """
    coupon_id   = job.get("coupon_id", "")
    coupon_url  = f"{API_URL}/cupon/{coupon_id}"

    # QR PNG temporal
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as qr_file:
        qr_path = qr_file.name

    try:
        qr_img = qrcode.make(coupon_url)
        qr_img = qr_img.resize((160, 160))
        qr_img.save(qr_path)

        # Texto de cabecera con drawtext (escapar : en ffmpeg)
        def esc(s: str) -> str:
            return s.replace("'", "\\'").replace(":", "\\:").replace(",", "\\,")

        # Composición ffmpeg: fondo del QR en esquina inferior derecha
        # El texto se superpone en la parte superior del video
        filter_complex = (
            f"[1:v]scale=160:160[qr];"
            f"[0:v][qr]overlay=W-180:H-180:format=auto,"
            f"drawtext=text='{esc(str(job.get('prompt',''))[:40])}'"
            f":x=20:y=20:fontsize=28:fontcolor=white"
            f":shadowx=2:shadowy=2:shadowcolor=black"
        )

        cmd = [
            "ffmpeg", "-y",
            "-i", raw_mp4,
            "-i", qr_path,
            "-filter_complex", filter_complex,
            "-c:v", "libx264", "-crf", "23", "-preset", "fast",
            "-movflags", "+faststart",
            out_mp4,
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            print(f"[warn] ffmpeg falló, usando video sin composición.\n{result.stderr[-400:]}")
            import shutil
            shutil.copy2(raw_mp4, out_mp4)
    finally:
        Path(qr_path).unlink(missing_ok=True)

# ── Subida a Supabase Storage ─────────────────────────────────────────────────

def upload_video(job_id: str, owner_id: str, mp4_path: str) -> str:
    """Sube el MP4 y devuelve la ruta en el bucket."""
    storage_path = f"{owner_id}/{job_id}/video.mp4"
    with open(mp4_path, "rb") as f:
        data = f.read()
    # upsert por si el job se reintentó
    supabase.storage.from_(BUCKET).upload(
        storage_path, data,
        file_options={"content-type": "video/mp4", "upsert": "true"},
    )
    return storage_path

# ── Proceso de un job ─────────────────────────────────────────────────────────

def process_job(job: dict) -> None:
    job_id   = job["id"]
    owner_id = job["owner_id"]
    prompt   = job.get("prompt", "")
    params   = job.get("params") or {}
    image_b64 = job.get("image_b64")

    print(f"\n[job {job_id}] Iniciando. Prompt: {prompt[:80]}", flush=True)

    with tempfile.TemporaryDirectory() as tmpdir:
        raw_mp4  = os.path.join(tmpdir, "raw.mp4")
        final_mp4 = os.path.join(tmpdir, "final.mp4")
        img_path  = None

        try:
            # Decodificar imagen si viene adjunta
            if image_b64:
                img_path = os.path.join(tmpdir, "input_image.jpg")
                with open(img_path, "wb") as f:
                    f.write(base64.b64decode(image_b64))
                print(f"[job {job_id}] Imagen de entrada: {img_path}", flush=True)

            # Generar video base con Wan 2.2
            t0 = time.time()
            generate_video(prompt, img_path, params, raw_mp4)
            elapsed = time.time() - t0
            size_mb = Path(raw_mp4).stat().st_size / (1024 * 1024)
            print(f"[job {job_id}] Video generado en {elapsed:.0f}s, {size_mb:.1f} MB", flush=True)

            # Composición del anuncio (overlay QR + texto)
            compose_ad(raw_mp4, job, final_mp4)
            print(f"[job {job_id}] Composición completada", flush=True)

            # Subir a Supabase
            storage_path = upload_video(job_id, owner_id, final_mp4)
            print(f"[job {job_id}] Subido: {storage_path}", flush=True)

            report_done(job_id, storage_path)
            print(f"[job {job_id}] ✅ Done", flush=True)

        except Exception as exc:
            print(f"[job {job_id}] ❌ Error: {exc}", flush=True)
            report_fail(job_id, str(exc))

# ── Main ──────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="Wan 2.2 Worker para Ecocupon")
    parser.add_argument("--loop", action="store_true", help="Bucle hasta que no haya jobs")
    parser.add_argument("--poll-interval", type=int, default=10, help="Segundos entre polls (--loop)")
    args = parser.parse_args()

    print(f"[worker] Worker ID: {WORKER_ID}", flush=True)
    print(f"[worker] API: {API_URL}", flush=True)
    print(f"[worker] Wan dir: {WAN_DIR}", flush=True)

    if not WAN_DIR.exists():
        print(f"[error] No se encontró el repo Wan2.2 en {WAN_DIR}. Ejecuta primero las celdas de instalación.")
        sys.exit(1)
    if not CKPT_DIR.exists():
        print(f"[error] No se encontraron los pesos en {CKPT_DIR}. Ejecuta primero la celda de descarga.")
        sys.exit(1)

    rounds = 0
    while True:
        job = claim_job()
        if not job:
            print(f"[worker] No hay jobs en cola.", flush=True)
            if not args.loop:
                break
            print(f"[worker] Esperando {args.poll_interval}s...", flush=True)
            time.sleep(args.poll_interval)
            continue

        process_job(job)
        rounds += 1

        if not args.loop:
            break

    print(f"[worker] Procesados {rounds} jobs. Saliendo.", flush=True)

if __name__ == "__main__":
    main()
