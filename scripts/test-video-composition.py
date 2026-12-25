"""Prueba local sin acceso a servicios ni GPU: compone dos MP4 sintéticos."""
import ast
import json
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import qrcode

API_URL = "https://www.ecocupon.cl"
source = Path(__file__).resolve().parents[1] / "kaggle" / "wan_worker.py"
node = next(n for n in ast.parse(source.read_text()).body if isinstance(n, ast.FunctionDef) and n.name == "compose_ad")
exec(compile(ast.Module(body=[node], type_ignores=[]), str(source), "exec"))

with tempfile.TemporaryDirectory() as folder:
    raw = str(Path(folder) / "raw.mp4")
    subprocess.run(["ffmpeg","-v","error","-y","-f","lavfi","-i","color=c=darkgreen:s=1280x704:r=24:d=1","-c:v","libx264","-pix_fmt","yuv420p",raw],check=True)
    for live in (True, False):
        out = str(Path(folder) / f"ad-{live}.mp4")
        compose_ad(raw, {"coupon_id":"test","upload":{"offer":{"business_name":"Taller de prueba","title":"Pastillas de freno","discount_percentage":20,"live":live}}}, out)
        assert Path(out).stat().st_size > 0
        overlay = Image.open(str(Path(out).with_suffix(".png")))
        # El QR solo se compone en oferta publicada.
        assert (overlay.getpixel((1100,550))[3] > 0) == live
        print("PASS", "public" if live else "draft", Path(out).stat().st_size)
