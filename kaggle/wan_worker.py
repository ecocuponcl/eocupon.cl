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
  ECOCUPON_API_URL     URL HTTPS del entorno aislado (sin trailing slash)
  VIDEO_WORKER_KEY     clave compartida con el servidor
  SUPABASE_URL         URL del proyecto Supabase
  SUPABASE_PUBLISHABLE_KEY clave pública de Supabase

Uso:
  python wan_worker.py           # ejecuta una ronda y sale
  python wan_worker.py --wait-seconds 300  # espera acotada, procesa máximo un job
"""

import argparse
import base64
import json
import os
import shutil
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
SUPABASE_KEY  = os.environ["SUPABASE_PUBLISHABLE_KEY"]
WORKER_ID     = "kaggle-" + str(os.getpid()) + "-" + __import__("uuid").uuid4().hex

# Rutas del notebook oficial (generate.py + checkpoint)
WAN_DIR  = Path("/kaggle/working/Wan2.2")
CKPT_DIR = Path("/kaggle/working/Wan2.2-TI2V-5B")

# Rutas del notebook Wan2GP (wgp.py + modelo descargado en el primer uso)
WAN2GP_DIR = Path("/kaggle/working/Wan2GP")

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

def send_heartbeat() -> None:
    """Registra un latido para que el servidor sepa que hay worker operativo."""
    response = requests.post(
        f"{API_URL}/api/creative/video/heartbeat",
        headers=api_headers(), timeout=15, allow_redirects=False,
    )
    response.raise_for_status()
    if response.status_code != 200 or response.json().get("ok") is not True:
        raise RuntimeError("El servidor no confirmó el latido")

def start_heartbeat_thread(interval: int = 60):
    import threading
    def loop():
        while True:
            time.sleep(interval)
            try:
                send_heartbeat()
            except Exception:
                print("[worker] Latido no confirmado por el servidor.", flush=True)
    thread = threading.Thread(target=loop, daemon=True, name="ecocupon-heartbeat")
    thread.start()
    return thread

def claim_job() -> dict | None:
    """Obtiene el siguiente job en cola. Devuelve None si no hay."""
    r = requests.get(f"{API_URL}/api/creative/video/next", headers=api_headers(), timeout=30)
    if r.status_code == 204:
        return None
    r.raise_for_status()
    data = r.json()
    return data.get("job") and {**data["job"], "image_b64": data.get("image_b64"), "upload": data["upload"]}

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
        response = requests.post(
            f"{API_URL}/api/creative/video/{job_id}/fail",
            headers=api_headers(),
            json={"error": error[:400]},
            timeout=30,
        )
        response.raise_for_status()
    except Exception as e:
        print(f"[warn] No se pudo reportar fallo del job {job_id}: {e}")

# ── Generación de video ────────────────────────────────────────────────────────

# El worker soporta dos motores según el notebook disponible:
#   MOTOR 1 — generate.py (Wan2.2 oficial, notebook T4×2 original)
#     Requiere: WAN_DIR/generate.py + pesos en CKPT_DIR
#   MOTOR 2 — wgp.py --process (Wan2GP headless, notebook P100 trackeado)
#     Requiere: WAN2GP_DIR/wgp.py + modelo descargado en el primer uso
#
# Se selecciona automáticamente según qué directorio existe en el entorno.

def _detect_engine() -> str:
    """Devuelve 'wgp' si está el repo Wan2GP, 'wan' si está el generate.py oficial."""
    if (WAN2GP_DIR / "wgp.py").exists():
        return "wgp"
    if (WAN_DIR / "generate.py").exists():
        return "wan"
    raise RuntimeError(
        "No se encontró ningún motor de video. "
        f"Esperado Wan2GP en {WAN2GP_DIR} o generate.py en {WAN_DIR}. "
        "Ejecuta primero las celdas de instalación del notebook."
    )


def _build_wgp_queue_json(prompt: str, image_path: str | None, params: dict, out_dir: str) -> str:
    """Genera el JSON de cola que wgp.py --process entiende para TI2V-5B."""
    size = params.get("size", "1280x704")
    # wgp usa 'x' como separador; el worker puede recibir '*' del campo params
    size = size.replace("*", "x")
    video_length = params.get("num_frames", 65)

    task: dict = {
        "params": {
            "model_type": "ti2v_2_2",
            "prompt": prompt,
            "resolution": size,
            "video_length": video_length,
            "num_inference_steps": params.get("num_inference_steps", 30),
            "guidance_scale": params.get("guidance_scale", 5.0),
        }
    }
    if image_path:
        task["params"]["image_start"] = image_path

    queue_path = os.path.join(out_dir, "job_queue.json")
    with open(queue_path, "w") as f:
        import json as _json
        _json.dump([task], f)
    return queue_path


def generate_video(prompt: str, image_path: str | None, params: dict, out_path: str) -> None:
    """Genera el video usando el motor disponible en el entorno del notebook."""
    engine = _detect_engine()

    if engine == "wan":
        # Motor original: generate.py (notebook T4×2)
        size       = params.get("size", "1280*704")
        num_frames = str(params.get("num_frames", 65))
        cmd = [
            sys.executable, "generate.py",
            "--task",                "ti2v-5B",
            "--size",                size,
            "--ckpt_dir",            str(CKPT_DIR),
            "--offload_model",       "True",
            "--convert_model_dtype",
            "--t5_cpu",
            "--frame_num",           num_frames,
            "--prompt",              prompt,
            "--save_file",           out_path,
        ]
        if image_path:
            cmd += ["--image", image_path]
        print(f"[wan] Ejecutando generate.py ...", flush=True)
        result = subprocess.run(cmd, cwd=str(WAN_DIR), capture_output=False, text=True, timeout=5400)
        if result.returncode != 0:
            raise RuntimeError(f"generate.py terminó con código {result.returncode}")

    else:
        # Motor Wan2GP: wgp.py --process <queue.json> (notebook P100 trackeado)
        out_dir = str(Path(out_path).parent)
        queue_path = _build_wgp_queue_json(prompt, image_path, params, out_dir)
        cmd = [
            sys.executable, "wgp.py",
            "--process",    queue_path,
            "--output-dir", out_dir,
            "--profile",    "4",
            "--attention",  "sdpa",
            "--quantize-transformer", "True",
        ]
        print(f"[wgp] Ejecutando wgp.py --process {queue_path} ...", flush=True)
        result = subprocess.run(cmd, cwd=str(WAN2GP_DIR), capture_output=False, text=True, timeout=5400)
        if result.returncode != 0:
            raise RuntimeError(f"wgp.py --process terminó con código {result.returncode}")

        # wgp.py guarda el video en out_dir con nombre autogenerado; renombramos al path esperado.
        candidates = sorted(Path(out_dir).glob("*.mp4"), key=lambda p: p.stat().st_mtime, reverse=True)
        candidates = [c for c in candidates if c.resolve() != Path(out_path).resolve()]
        if not candidates:
            raise RuntimeError(f"wgp.py no produjo ningún MP4 en {out_dir}")
        Path(candidates[0]).rename(out_path)
        print(f"[wgp] Video guardado como {out_path}", flush=True)

    if not Path(out_path).exists():
        raise RuntimeError(f"El motor de video no produjo el archivo esperado: {out_path}")

# ── Composición del anuncio (texto + QR del cupón) ───────────────────────────

def compose_ad(raw_mp4: str, job: dict, out_mp4: str) -> None:
    """Incluye oferta real y QR solo si el cupón está publicado. Falla si no compone."""
    offer = job["upload"]["offer"]
    dims = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height", "-of", "json", raw_mp4,
    ]))["streams"][0]
    w, h = dims["width"], dims["height"]
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    bar = max(64, h // 8)
    draw.rectangle((0, 0, w, bar), fill=(8, 47, 50, 235))
    draw.rectangle((0, h-bar, w, h), fill=(8, 47, 50, 235))
    margin = max(12, w // 40)
    def text_fit(text, x, y, max_width, size):
        while size >= 12:
            try:
                font = ImageFont.truetype("DejaVuSans-Bold.ttf", size)
            except OSError:
                font = ImageFont.load_default(size=max(size, 16))
            if draw.textlength(text, font=font) <= max_width:
                draw.text((x,y), text, font=font, fill="white")
                return
            size -= 1
        raise ValueError("El texto no cabe en la pieza")
    text_fit(str(offer["business_name"]), margin, 10, w-2*margin, bar//3)
    text_fit(str(offer.get("title") or "Oferta especial"), margin, bar//2, w-2*margin, bar//3)
    qr_size = min(w//4, h//4)
    if offer["live"]:
        qr = qrcode.make(f"{API_URL}/cupon/{job['coupon_id']}").convert("RGBA")
        qr = qr.resize((qr_size, qr_size), Image.Resampling.NEAREST)
        overlay.paste(qr, (w-qr_size-margin, h-qr_size-margin))
    discount = f"{offer['discount_percentage']}% de descuento" if offer["live"] else "BORRADOR · NO PUBLICAR"
    text_fit(discount, margin, h-bar+bar//4, w-2*margin-(qr_size+margin if offer["live"] else 0), bar//2)
    overlay_path = str(Path(out_mp4).with_suffix(".png"))
    overlay.save(overlay_path)
    subprocess.run([
        "ffmpeg", "-y", "-i", raw_mp4, "-i", overlay_path,
        "-filter_complex", "[0:v][1:v]overlay=0:0:format=auto",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23",
        "-preset", "fast", "-movflags", "+faststart", out_mp4,
    ], check=True, timeout=180)
    if not Path(out_mp4).is_file() or Path(out_mp4).stat().st_size == 0:
        raise RuntimeError("No se produjo el anuncio compuesto")


def upload_video(job: dict, mp4_path: str) -> str:
    """Sube únicamente al destino firmado por EcoCupon."""
    storage_path = job["upload"]["path"]
    with open(mp4_path, "rb") as file:
        supabase.storage.from_(BUCKET).upload_to_signed_url(
            path=storage_path, token=job["upload"]["token"], file=file,
            file_options={"content-type": "video/mp4"},
        )
    return storage_path

# ── Proceso de un job ─────────────────────────────────────────────────────────

def process_job(job: dict) -> bool:
    job_id   = job["id"]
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
            storage_path = upload_video(job, final_mp4)
            print(f"[job {job_id}] Subido: {storage_path}", flush=True)

            report_done(job_id, storage_path)
            print(f"[job {job_id}] ✅ Done", flush=True)
            return True

        except Exception as exc:
            print(f"[job {job_id}] ❌ Error: {exc}", flush=True)
            report_fail(job_id, str(exc))
            return False

# ── Main ──────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="Wan 2.2 Worker para Ecocupon")
    parser.add_argument("--loop", action="store_true", help="Bucle continuo hasta interrupción")
    parser.add_argument("--poll-interval", type=int, default=10, help="Segundos entre polls")
    parser.add_argument("--wait-seconds", type=int, default=0, help="Espera máxima por el primer job sin --loop")
    args = parser.parse_args()
    if args.wait_seconds < 0 or args.poll_interval < 1:
        parser.error("wait-seconds debe ser >= 0 y poll-interval >= 1")

    print(f"[worker] Worker ID: {WORKER_ID}", flush=True)
    print(f"[worker] API: {API_URL}", flush=True)

    # No anunciar disponibilidad antes de verificar motor y herramientas.
    engine = _detect_engine()
    if engine == "wan" and not CKPT_DIR.is_dir():
        raise RuntimeError("No se encontró el checkpoint Wan2.2")
    for binary in ("ffmpeg", "ffprobe"):
        if not shutil.which(binary):
            raise RuntimeError(f"Falta {binary}")
    print(f"[worker] Motor detectado: {engine}", flush=True)
    if engine == "wan":
        print(f"[worker] Wan dir: {WAN_DIR}", flush=True)
    else:
        print(f"[worker] Wan2GP dir: {WAN2GP_DIR}", flush=True)

    # Si el servidor rechaza el latido inicial, no tomar trabajos.
    send_heartbeat()
    start_heartbeat_thread()
    rounds = 0
    deadline = time.monotonic() + args.wait_seconds
    while True:
        job = claim_job()
        if not job:
            print(f"[worker] No hay jobs en cola.", flush=True)
            if not args.loop and time.monotonic() >= deadline:
                print("[worker] No se recibió ningún job de prueba.", flush=True)
                return 2 if args.wait_seconds else 0
            wait = args.poll_interval if args.loop else min(args.poll_interval, max(0, deadline - time.monotonic()))
            print(f"[worker] Esperando {wait:.1f}s...", flush=True)
            time.sleep(wait)
            continue

        success = process_job(job)
        rounds += 1

        if not args.loop:
            print(f"[worker] Procesados {rounds} jobs. Saliendo.", flush=True)
            return 0 if success else 1

if __name__ == "__main__":
    sys.exit(main())
