"""
Prueba acotada de video Wan2GP (P100), EXCLUSIVAMENTE en staging.

1. Verifica que el despliegue de prueba apunta a una base aislada, sin
   datos de clientes, y usa una VIDEO_WORKER_KEY exclusiva de staging.
   Un preview por sí solo NO garantiza aislamiento. Si no existe staging,
   detente: prueba Wan2GP localmente sin conectar la cola de EcoCupon.
2. En Kaggle, ejecuta las celdas de instalación del notebook (0 y 1).
   No inicies la UI pública de Gradio. Copia el wan_worker.py revisado del
   mismo commit de esta celda a /kaggle/working/wan_worker.py.
3. Añade los Secrets de staging ECOCUPON_API_URL, VIDEO_WORKER_KEY,
   SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY; nunca uses los de producción
   ni service_role. Tras comprobar el aislamiento, añade
   ECOCUPON_STAGING_CONFIRMED con valor 1.
4. Ejecuta esta celda. Espera un latido confirmado y crea UN job desde
   la interfaz de Creative en staging con una foto y cupón de prueba.
   No insertes directamente en video_jobs ni uses clientes reales.
5. La celda espera hasta cinco minutos por un job, procesa como máximo
   uno y termina con código distinto de cero si no hay job o falla.
   Interrumpe si quieres detenerla. El TTL del latido es de 180 s.
6. Verifica MP4, QR, duración, consumo y estado final en staging.
   No habilites VIDEO_ENABLED en producción ni prometas una cuota GPU
   o un costo comercial hasta una prueba real y revisión de condiciones.

La celda no descarga código de una rama mutable ni imprime los Secrets.
"""
import os
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlparse

REQUIRED = ("ECOCUPON_API_URL", "VIDEO_WORKER_KEY", "SUPABASE_URL",
            "SUPABASE_PUBLISHABLE_KEY", "ECOCUPON_STAGING_CONFIRMED")
PROD_REF = "vwjdfyljacoxwabtfoco"
PROD_DOMAINS = ("ecocupon.cl", "eocupon.cl")


def validate_staging(values):
    if any(not values.get(name) for name in REQUIRED):
        raise RuntimeError("Falta configuración de staging; prueba cancelada.")
    if values["ECOCUPON_STAGING_CONFIRMED"] != "1":
        raise RuntimeError("Confirma el aislamiento de staging antes de probar.")
    for name in ("ECOCUPON_API_URL", "SUPABASE_URL"):
        parsed = urlparse(values[name])
        host = (parsed.hostname or "").lower().rstrip(".")
        if (parsed.scheme != "https" or not host or parsed.username or
                parsed.password or parsed.query or parsed.fragment or
                parsed.path not in ("", "/")):
            raise RuntimeError(f"{name} debe ser una URL HTTPS de staging.")
        if PROD_REF in host or any(
            host == domain or host.endswith("." + domain) for domain in PROD_DOMAINS
        ):
            raise RuntimeError("Destino de producción prohibido.")


def main():
    from kaggle_secrets import UserSecretsClient
    secrets = UserSecretsClient()
    values = {}
    for name in REQUIRED:
        try:
            values[name] = secrets.get_secret(name)
        except Exception:
            raise RuntimeError(f"Falta el Secret de staging {name}.") from None
    validate_staging(values)
    worker = Path("/kaggle/working/wan_worker.py")
    if not worker.is_file():
        raise RuntimeError("Copia antes el worker revisado del mismo commit.")
    os.environ.update(values)
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q",
                           "requests", "qrcode[pil]", "supabase"])
    subprocess.check_call([sys.executable, str(worker), "--wait-seconds", "300",
                           "--poll-interval", "10"])


if __name__ == "__main__":
    main()
