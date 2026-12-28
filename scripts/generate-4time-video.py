"""Video publicitario real del producto vinculado de 4Time (recorrido mínimo).

Fotografía real del catálogo → composición determinista con barras/precios
→ movimiento (zoom lento) → MP4 H.264 1080x1920 → vista previa local.

Reutiliza compose_ad de kaggle/wan_worker.py (barras, textos y QR solo en
modo publicado). Modo borrador por defecto; el modo live usa el cupón público
vigente para que el QR resuelva. Sin IA generativa ni servicios pagados.

Uso:
  PRODUCT_IMAGE_URL=<foto catálogo> COUPON_ID=<QA privado> \
  PUBLIC_COUPON_ID=<público vigente> python3 scripts/generate-4time-video.py
"""
import ast
import json
import os
import subprocess
import tempfile
from pathlib import Path
import qrcode
from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).resolve().parents[1] / "docs/reports/iteration-04-assets"
ASSETS.mkdir(parents=True, exist_ok=True)

image_url = os.environ["PRODUCT_IMAGE_URL"]
coupon_id = os.environ["COUPON_ID"]
public_coupon_id = os.environ["PUBLIC_COUPON_ID"]

source = Path(__file__).resolve().parents[1] / "kaggle" / "wan_worker.py"
node = next(n for n in ast.parse(source.read_text()).body if isinstance(n, ast.FunctionDef) and n.name == "compose_ad")
exec(compile(ast.Module(body=[node], type_ignores=[]), str(source), "exec"))
API_URL = "https://www.ecocupon.cl"

with tempfile.TemporaryDirectory() as folder:
    photo = Path(folder) / "product.jpg"
    subprocess.run(["curl", "-fsS", image_url, "-o", str(photo)], check=True)
    base = Path(folder) / "base.png"
    # Encuadre vertical 1080x1920 desde la foto real, con margen para barras.
    Image.open(photo).convert("RGB").resize((1080, 1920), Image.LANCZOS).save(base)

    raw = Path(folder) / "raw.mp4"
    subprocess.run([
        "ffmpeg", "-v", "error", "-y",
        "-loop", "1", "-t", "12", "-i", str(base),
        "-vf", ("scale=1080:1920,zoompan=z='min(zoom+0.0006,1.15)':"
                "d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920:fps=25"),
        "-r", "25", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-preset", "fast",
        str(raw)], check=True)

    for mode, coupon in (("draft", coupon_id), ("live", public_coupon_id)):
        out = ASSETS / f"iteration-04-4time-{mode}-ad-story.mp4"
        compose_ad(str(raw), {
            "coupon_id": coupon,
            "upload": {"offer": {
                "business_name": "4Time Repuestos",
                "title": "Aceite Castrol 4T Actevo 20W50 1L · antes $13.500 · ahora $11.475",
                "discount_percentage": 15,
                "live": mode == "live",
            }},
        }, str(out))
        probe = subprocess.check_output([
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=codec_name,width,height,duration",
            "-of", "default=nw=1", str(out)]).decode().strip()
        print("PASS", mode, out.name, out.stat().st_size, "bytes ·", probe)
    for mode in ("draft", "live"):
        overlay = ASSETS / f"iteration-04-4time-{mode}-ad-story.png"
        if overlay.exists():
            overlay.unlink()
print("Salida:", ASSETS)
