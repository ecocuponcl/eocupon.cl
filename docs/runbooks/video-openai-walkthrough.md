# Video walkthrough para OpenAI — Guión operativo

Fecha: 27 de diciembre de 2026.
Destino: portal de revisión del complemento de ChatGPT.
Formato requerido: grabación real de pantalla, no animación ni mockup.
Duración objetivo: 3-4 minutos.

---

## Preparación antes de grabar

1. Levantar `pnpm dev` localmente o verificar que producción esté disponible.
2. Tener una cuenta de prueba lista (no la misma cuenta de producción con datos reales).
3. Instalar el complemento en ChatGPT con esa cuenta desde el portal de desarrollo.
4. Verificar que `get_account` devuelve el plan correcto antes de empezar a grabar.
5. Crear 2-3 cupones de prueba en el dashboard para que `list_coupons` muestre resultados.
6. Si se va a demostrar Jumpseller: tener la tienda de desarrollo conectada con al menos 1 producto.

---

## Guión del walkthrough (secuencia de pantalla)

### Escena 1 — Instalar el complemento (0:00-0:30)

Acción: abrir ChatGPT → Explorar GPTs o Plugins → buscar "EcoCupon" → instalar.
Si no está publicado aún, mostrar la URL directa al MCP server en el chat.

Texto en pantalla: *"EcoCupon — complemento para comercios chilenos"*

---

### Escena 2 — Autorizar con OAuth (0:30-1:00)

Acción: el complemento pide autorización → abrir el popup de OAuth de Supabase →
iniciar sesión con la cuenta de prueba → aprobar los scopes → volver al chat.

Punto a mostrar: el chat recibe confirmación de que la conexión fue exitosa.

---

### Escena 3 — Caso positivo 1: ver mi cuenta (1:00-1:30)

Prompt: `Muéstrame mi cuenta de EcoCupon`

Resultado esperado: el asistente llama `get_account` y devuelve:
- Nombre del comercio
- Plan efectivo (ej: Emprendedor)
- Cupones usados este mes y límite
- Funcionalidades habilitadas

Punto a mostrar: los datos son los reales de la cuenta, no de otra.

---

### Escena 4 — Caso positivo 2: listar cupones (1:30-2:00)

Prompt: `Lista mis cupones`

Resultado esperado: el asistente llama `list_coupons` y devuelve los cupones
con título, código, descuento y estado. Si hay enlace público, se muestra.

---

### Escena 5 — Caso positivo 3: crear un cupón (2:00-2:40)

Prompt: `Crea un cupón de 20% para [nombre del negocio] con código PRUEBA20`

Resultado esperado:
- El asistente llama `create_coupon`
- Devuelve el ID del cupón y el enlace: `https://www.ecocupon.cl/cupon/{id}`
- Abrir el enlace en el navegador y verificar que el cupón existe con los datos correctos

Punto a mostrar: el cupón aparece en la web de EcoCupon con los datos exactos del chat.

---

### Escena 6 — Caso positivo 4: ver métricas (2:40-3:00)

Prompt: `¿Cuántas veces canjearon el cupón PRUEBA20?`

Resultado esperado: el asistente llama `get_coupon_metrics` y devuelve
vistas, compartidos y canjes.

---

### Escena 7 — Casos negativos (3:00-3:40)

**Negativo 1:** intentar crear cupón excediendo el límite del plan.
Prompt: crear el cupón 51 con plan Emprendedor (límite 50/mes).
Resultado esperado: el asistente informa el límite y sugiere `/precios`.

**Negativo 2:** intentar `link_jumpseller_product` con plan Emprendedor.
Resultado esperado: el asistente informa que requiere plan Ecommerce.

**Negativo 3:** revocar la sesión OAuth (en Supabase Auth dashboard → eliminar sesión),
volver al chat y pedir `Muéstrame mi cuenta`.
Resultado esperado: el complemento responde con error de autenticación, no datos del usuario anterior.

---

### Escena 8 — Cierre (3:40-4:00)

Mostrar brevemente `https://www.ecocupon.cl` y el panel del dashboard con el cupón recién creado.
Texto en pantalla: *"EcoCupon — disponible para comercios en Chile"*

---

## Pipeline de edición FFmpeg

Una vez grabada la pantalla (`.mov` o `.mp4`), usar este pipeline:

```bash
# 1. Recortar secciones innecesarias (ajustar tiempos según la grabación real)
# Ejemplo: eliminar pausas largas
ffmpeg -i grabacion-original.mov \
  -filter_complex "
    [0:v]trim=start=0:end=30,setpts=PTS-STARTPTS[v1];
    [0:v]trim=start=35:end=90,setpts=PTS-STARTPTS[v2];
    [0:v]trim=start=95:end=240,setpts=PTS-STARTPTS[v3];
    [v1][v2][v3]concat=n=3:v=1:a=0[vout]
  " \
  -map "[vout]" \
  -c:v libx264 -preset fast -crf 22 \
  walkthrough-recortado.mp4

# 2. Añadir título de apertura (5 segundos)
ffmpeg -i walkthrough-recortado.mp4 \
  -vf "drawtext=text='EcoCupon — Complemento para ChatGPT':
       fontsize=48:fontcolor=white:
       x=(w-text_w)/2:y=(h-text_h)/2:
       enable='between(t,0,5)':
       box=1:boxcolor=black@0.6:boxborderw=10" \
  -c:v libx264 -preset fast -crf 22 \
  walkthrough-con-titulo.mp4

# 3. Añadir subtítulos de las escenas
# (crear archivo subtitulos.srt con los timestamps exactos)
ffmpeg -i walkthrough-con-titulo.mp4 \
  -vf "subtitles=subtitulos.srt:force_style='FontSize=24,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2'" \
  -c:v libx264 -preset fast -crf 22 \
  walkthrough-final.mp4

# 4. Verificar duración y dimensiones finales
ffprobe -v quiet -show_format -show_streams walkthrough-final.mp4 | grep -E "duration|width|height|codec_name"
```

### Plantilla de subtítulos (subtitulos.srt)

```srt
1
00:00:00,000 --> 00:00:05,000
EcoCupon · Complemento para ChatGPT

2
00:00:30,000 --> 00:00:55,000
Autorización OAuth con cuenta de comercio

3
00:01:00,000 --> 00:01:30,000
Caso 1: consultar estado del plan y límites

4
00:01:30,000 --> 00:02:00,000
Caso 2: listar mis cupones activos

5
00:02:00,000 --> 00:02:40,000
Caso 3: crear un cupón desde el chat

6
00:02:40,000 --> 00:03:00,000
Caso 4: consultar métricas de canjes

7
00:03:00,000 --> 00:03:40,000
Casos negativos: límites de plan y revocación de sesión

8
00:03:40,000 --> 00:04:00,000
EcoCupon · disponible para comercios en Chile
```

---

## Checklist antes de enviar

- [ ] Video grabado con el complemento real, no con mocks
- [ ] Se ven los 5 casos positivos y 3 negativos
- [ ] El cupón creado en el chat es visible en `https://www.ecocupon.cl/cupon/{id}`
- [ ] El caso negativo de revocación muestra un error limpio, no datos del usuario anterior
- [ ] La duración es ≤ 5 minutos
- [ ] El video tiene subtítulos o títulos que identifican cada caso
- [ ] El formato es MP4 (H.264), resolución mínima 1280×720
- [ ] No se muestran contraseñas, tokens ni credenciales en pantalla

---

## Nota sobre eco-mcp.mp4

El archivo `public/tutorial/eco-mcp.mp4` (48 s, 1080×900) es una guía del
servidor MCP para desarrolladores, no un walkthrough del complemento de ChatGPT.
No sirve como sustituto para la revisión de OpenAI.
