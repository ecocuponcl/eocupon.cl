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

## Método de grabación (reproducible)

1. **Cuentas demo** (`demo-ecommerce@…` plan Ecommerce, `demo-emprendedor@…`
   plan Emprendedor) y catálogo demo autorizado (cuenta Jumpseller de
   desarrollo con producto `ECO-RC1-DEMO-001`); contraseñas rotadas a valores
   de prueba guardados en `.env.openai-demo.local` (0600, gitignored) y nunca
   visibles en pantalla.
2. **OAuth real con DCR**: registro dinámico en
   `…/auth/v1/oauth/clients/register`, `authorize` con PKCE, consentimiento del
   comercio y canje del código; el token permanece solo en memoria del
   proceso de grabación (nunca se imprime ni se muestra).
3. Cada caso se ejecuta con JSON-RPC real contra
   `https://www.ecocupon.cl/api/mcp/coupons` con el token OAuth anterior; la
   página de consola renderiza solicitud y respuesta saneadas (sin tokens).
   Entre casos se muestran pantallas reales del panel del comercio
   (cupón `REVISION15` como borrador privado, métricas, catálogo).
4. Negativo 3: se revoca el consentimiento y la siguiente llamada devuelve
   401 con `WWW-Authenticate`; se muestra el mensaje limpio, sin datos previos.
5. Grabación Playwright `recordVideo` → WebM → FFmpeg (H.264 1280x720,
   título de apertura + subtítulos por caso, ≤5 min).

## Entregable

- Archivo fuente: `docs/reports/openai-review-assets/ecocupon-walkthrough-2.0.1.mp4`
- URL pública HTTPS (campo Video walkthrough URL): se registra en
  `docs/runbooks/chatgpt-plugin-requisitos.md` (R1) al publicar el archivo.

## Pipeline FFmpeg usado

```bash
ffmpeg -i walkthrough.webm -vf "scale=1280:720" \
  -c:v libx264 -preset fast -crf 22 -pix_fmt yuv420p -movflags +faststart \
  walkthrough-720p.mp4
# título + subtítulos por caso (subtitulos.srt con los tiempos reales):
ffmpeg -i walkthrough-720p.mp4 \
  -vf "subtitles=subtitulos.srt:force_style='FontSize=22,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2'" \
  -c:v libx264 -preset fast -crf 22 -pix_fmt yuv420p -movflags +faststart \
  ecocupon-walkthrough-2.0.1.mp4
ffprobe -v quiet -show_entries stream=codec_name,width,height -show_entries format=duration,size
```

## Checklist antes de Submit for review

- [x] Casos = manifiesto 2.0.1 (5 positivos, 3 negativos)
- [x] OAuth DCR + consentimiento reales en pantalla; token nunca visible
- [x] Cupón `REVISION15` creado como borrador privado y visible en el panel
- [x] Métricas y recursos mostrados sin prometer distribución pública
- [x] Catálogo demo y vinculación confirmada mostrados
- [x] Negativos: plan, acceso cruzado (no encontrado) y revocación (401)
- [x] MP4 H.264 1280x720, duración ≤5 min, alojado en URL HTTPS pública
- [x] Sin contraseñas, tokens, secretos ni datos de clientes reales en pantalla
- [ ] Submit for review — solo tras confirmar URL accesible y paquete 2.0.1 verificado

## Nota de honestidad

El video publicitario generado por Creative NO se usa como sustituto: es pieza
de marketing del comercio. Esta grabación documenta el complemento ChatGPT con
flujo OAuth y las ocho operaciones certificadas del manifiesto.
