"""
Celda adicional para el notebook existente:
  smarteros/wan2-2-ti2v-5b-text-image-to-video-720p

Pega este bloque al final del notebook como una celda nueva.
No modifica ni reemplaza ninguna celda anterior.

Requiere configurar en Kaggle > Settings > Secrets:
  ECOCUPON_API_URL     → https://eocupon.cl
  VIDEO_WORKER_KEY     → (clave del servidor, ver .env.local del proyecto)
  SUPABASE_URL         → (igual que NEXT_PUBLIC_SUPABASE_URL)
  SUPABASE_SERVICE_KEY → (igual que SUPABASE_SERVICE_ROLE_KEY)
"""

import os, subprocess, sys

# Instala dependencias ligeras si faltan
subprocess.check_call([sys.executable, "-m", "pip", "install", "-q",
                       "requests", "qrcode[pil]", "supabase"])

# Descarga el worker desde el repo del proyecto (o cópialo manualmente al output dir)
worker_url = "https://raw.githubusercontent.com/SmarterCL/eocupon.cl/main/kaggle/wan_worker.py"
worker_path = "/kaggle/working/wan_worker.py"

import urllib.request
try:
    urllib.request.urlretrieve(worker_url, worker_path)
    print(f"Worker descargado en {worker_path}")
except Exception as e:
    print(f"No se pudo descargar el worker: {e}")
    print("Copia wan_worker.py manualmente a /kaggle/working/wan_worker.py")

# Ejecutar el worker: procesa todos los jobs en cola y sale
# Cambia --loop y --poll-interval=30 para mantenerlo corriendo
%run /kaggle/working/wan_worker.py
