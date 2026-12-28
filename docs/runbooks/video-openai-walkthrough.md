# Video walkthrough para OpenAI — Guión operativo (paquete 2.0.1)

Fecha: 28 de diciembre de 2026 (iteración final de revisión).
Destino: portal de revisión del complemento de ChatGPT, campo
**Video walkthrough URL**.
Formato: grabación real de pantalla (browser Chromium 1280x720), sin mocks;
exportada a MP4 H.264 con FFmpeg y alojada en URL HTTPS pública.

---

## Fuente de verdad de los casos

Los cinco casos positivos y tres negativos son **exactamente** los
`review.test_cases` del manifiesto `plugin-package/plugin.json` (2.0.1):

Positivos
1. Identificar el comercio conectado — `get_account`.
2. Crear cupón privado de demo — `create_coupon` (código `REVISION15`, 15%).
3. Inspeccionar promoción existente y recursos — `list_coupons`, `get_coupon`,
   `get_coupon_metrics`, `get_creative_assets`.
4. Buscar productos del catálogo conectado — `get_account`, `list_catalog`.
5. Vincular el producto confirmado al cupón — `get_coupon`, `list_catalog`,
   `link_jumpseller_product`.

Negativos
1. Plan insuficiente — catálogo Jumpseller con cuenta demo Emprendedor.
2. Acceso cruzado — consultar un cupón privado de otro comercio.
3. Acceso revocado — tras revocar el consentimiento, sin datos del comercio.

## Método de grabación

Ejecutar `node scripts/e2e/openai-walkthrough-record.mjs` con Node 22 actualizado o superior. Lee la configuración pública de Supabase en `.env.local` y los dos pares OPENAI_DEMO_* de `.env.openai-demo.local` (0600). Las capturas quedan fuera de Git. La prueba escribe solo en el comercio demo y conserva el borrador. Si ya existe REVISION15, reutiliza el registro y reporta la creación omitida.

El cliente de prueba muestra el consentimiento de EcoCupon y los resultados resumidos de llamadas reales a /api/mcp/coupons. No usa la interfaz de ChatGPT. El SKU de prueba ECO-RC1-DEMO-001 está preautorizado en el guion. El enlace al panel se obtiene con get_coupon. Cada cuenta revoca el permiso de su propio cliente OAuth. El caso N3 exige HTTP 401 con desafío Bearer.

## FFmpeg

Esperar el cierre de Playwright y comprobar created=true en walkthrough-scenes.json. Revisar la toma, exportar a H.264 1280×720 y verificar el acceso sin sesión.

```bash
ffmpeg -i captura.webm -an -c:v libx264 -crf 20 -pix_fmt yuv420p -movflags +faststart ecocupon-review.mp4
ffprobe -v error -show_entries stream=codec_name,width,height -show_entries format=duration,size ecocupon-review.mp4
```
