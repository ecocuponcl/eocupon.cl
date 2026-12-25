"""Celda para conectar el notebook Wan 2.2 existente con EcoCupon.cl."""
import os
import subprocess
import sys
import urllib.request
from kaggle_secrets import UserSecretsClient

secrets = UserSecretsClient()
for name in ("ECOCUPON_API_URL", "VIDEO_WORKER_KEY", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"):
    os.environ[name] = secrets.get_secret(name)

# No se requiere ni se debe cargar la clave service_role en el notebook.
subprocess.check_call([sys.executable, "-m", "pip", "install", "-q",
                       "requests", "qrcode[pil]", "supabase"])
worker_url = "https://raw.githubusercontent.com/ecocuponcl/eocupon.cl/main/kaggle/wan_worker.py"
worker_path = "/kaggle/working/wan_worker.py"
urllib.request.urlretrieve(worker_url, worker_path)
# Solo procesa un trabajo por ejecución; evita un bucle desatendido en el piloto.
subprocess.check_call([sys.executable, worker_path])
