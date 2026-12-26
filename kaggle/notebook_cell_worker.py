"""
Celda para conectar el notebook Wan2GP (P100) con EcoCupon.cl.

INSTRUCCIONES PARA PEDRO — cómo ejecutar una prueba de video:
──────────────────────────────────────────────────────────────
Notebook: https://www.kaggle.com/code/smarteros/wan2-2-ti2v-5b-kaggle-p100

1. Abre el notebook en Kaggle.
2. Settings → Accelerator → GPU P100 x1.  Internet: ON.
3. Añade los siguientes Secrets en "Add-ons → Secrets" (ícono llave):
     ECOCUPON_API_URL          https://www.eocupon.cl
     VIDEO_WORKER_KEY          <valor de VIDEO_WORKER_KEY en .env.local>
     SUPABASE_URL              https://vwjdfyljacoxwabtfoco.supabase.co
     SUPABASE_PUBLISHABLE_KEY  <NEXT_PUBLIC_SUPABASE_ANON_KEY de .env.local>
4. Ejecuta la celda 0 (Environment Setup) y la celda 1 (Clone Wan2GP).
   Espera a que termine la instalación (~5 min).
5. NO ejecutes la celda 2 (wgp.py --listen --share).
   En su lugar, ejecuta esta celda (notebook_cell_worker.py).
6. El worker descargará el modelo Wan2.2 TI2V-5B automáticamente en el
   primer procesamiento (~10 GB, solo la primera vez).
7. Para lanzar un job de prueba, crea una pieza gráfica desde el panel de
   EcoCupon.cl con VIDEO_ENABLED=true en un entorno de staging, o bien
   inserta un job directamente en video_jobs con status='queued'.

Costo estimado por job:
  - GPU Kaggle P100: gratuito (cuota 30 h/sem); el job consume ~15-20 min.
  - Storage Supabase: ~20-50 MB por MP4 (incluido en el plan existente).
  - Sin cargo adicional en la iteración de prueba.

Video comercial en producción: NO habilitado. VIDEO_ENABLED=false.
"""
import os
import subprocess
import sys
import urllib.request

try:
    from kaggle_secrets import UserSecretsClient
    secrets = UserSecretsClient()
    for name in ("ECOCUPON_API_URL", "VIDEO_WORKER_KEY", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"):
        os.environ[name] = secrets.get_secret(name)
    print("[worker] Secrets cargados desde Kaggle.")
except Exception as e:
    print(f"[worker] Secrets no disponibles via Kaggle ({e}). Usando variables de entorno existentes.")

subprocess.check_call([sys.executable, "-m", "pip", "install", "-q",
                       "requests", "qrcode[pil]", "supabase"])

worker_url = "https://raw.githubusercontent.com/ecocuponcl/eocupon.cl/design/commercial-onboarding/kaggle/wan_worker.py"
worker_path = "/kaggle/working/wan_worker.py"
urllib.request.urlretrieve(worker_url, worker_path)
print(f"[worker] Descargado wan_worker.py desde la rama design/commercial-onboarding")

# --loop procesa un job y espera el siguiente con poll de 30 s.
# Interrumpir la celda detiene el worker; al perder latidos el servidor
# deja de aceptar nuevos jobs y los barridos liberan lo pendiente.
subprocess.check_call([sys.executable, worker_path, "--loop", "--poll-interval", "30"])
