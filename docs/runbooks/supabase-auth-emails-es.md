# Plantillas de autenticación · EcoCupon.cl

Aplicar en Supabase Dashboard → Authentication → Emails → Templates. No aplicar hasta verificar /auth/confirm y apple-icon.png en producción. Mantener SMTP y expiración existentes. La plantilla Magic Link ofrece un código (ideal para revisión MCP, preview y filtros que preabren enlaces) y un CTA para panel web productivo. Usar solo uno. El botón usa token_hash y evita depender del verificador PKCE del navegador; el código permite conservar el origen y la continuación OAuth. El enlace no conserva el contexto de autorización del asistente: usar el código en la ventana original. Confirmar signup, recovery y magic con cuentas de QA controladas. No almacenar tokens reales en logs; no introducir comodines de redirección. Google requiere allowlist de callback en el mismo origen; use el alias de rama exacto y el dominio productivo. La edición de plantillas en el dashboard es independiente del deploy Git. El remitente Supabase predeterminado no cambia con el HTML.

## Magic Link

Asunto: Accede a tu cuenta de EcoCupon.cl

```html
<!doctype html>
<html lang="es"><body style="margin:0;background:#f4f6f5;color:#172b25;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f5"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border-radius:16px;border:1px solid #e0e6e3">
<tr><td style="padding:30px 28px 10px">
<img src="https://www.ecocupon.cl/apple-icon.png" alt="Logo EcoCupon.cl" width="44" height="44" style="display:inline-block;vertical-align:middle;border-radius:10px"> <strong style="font-size:22px;vertical-align:middle">EcoCupon.cl</strong>
<h1 style="font-size:26px;line-height:1.2;margin:28px 0 12px">Tu acceso seguro a EcoCupon.cl</h1>
<p style="font-size:16px;line-height:1.6;margin:0 0 20px">Recibimos una solicitud para entrar a tu cuenta sin contraseña.</p>
<p style="font-size:14px;line-height:1.5;margin:0 0 8px">Si iniciaste sesión desde un asistente o una página de prueba, ingresa este código en esa misma ventana para continuar:</p><p style="font-family:monospace;font-size:32px;font-weight:bold;letter-spacing:6px;text-align:center;background:#eef5f2;border-radius:10px;padding:16px;margin:0 0 22px">{{ .Token }}</p><p style="font-size:14px;line-height:1.5">Si solo quieres entrar al panel web, utiliza el botón en su lugar. No necesitas hacer ambas cosas.</p>
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="background:#126748;border-radius:8px"><a href="https://www.ecocupon.cl/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email" style="display:inline-block;padding:14px 25px;font-weight:bold;color:#fff;text-decoration:none">Entrar a mi cuenta</a></td></tr></table>
<p style="font-size:13px;color:#52645d;line-height:1.6;margin:24px 0">Este acceso es personal, de un solo uso y vence automáticamente. Si no lo solicitaste, ignora este correo. Nunca compartas tu código o enlace.</p>
</td></tr><tr><td style="padding:20px 28px;border-top:1px solid #e0e6e3;font-size:13px;line-height:1.6;color:#52645d">¿Necesitas ayuda? <a href="https://wa.me/56979540471" style="color:#126748">Soporte por WhatsApp: +56 9 7954 0471</a><br><a href="https://www.ecocupon.cl" style="color:#126748">EcoCupon.cl</a> · Promociona tu negocio y conecta con tus clientes.</td></tr>
</table></td></tr></table></body></html>
```

## Confirm Signup

Asunto: Confirma tu correo y activa tu cuenta · EcoCupon.cl

```html
<!doctype html>
<html lang="es"><body style="margin:0;background:#f4f6f5;color:#172b25;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f5"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border-radius:16px;border:1px solid #e0e6e3">
<tr><td style="padding:30px 28px 10px">
<img src="https://www.ecocupon.cl/apple-icon.png" alt="Logo EcoCupon.cl" width="44" height="44" style="display:inline-block;vertical-align:middle;border-radius:10px"> <strong style="font-size:22px;vertical-align:middle">EcoCupon.cl</strong>
<h1 style="font-size:26px;line-height:1.2;margin:28px 0 12px">¡Te damos la bienvenida!</h1>
<p style="font-size:16px;line-height:1.6;margin:0 0 20px">Confirma tu correo para activar tu cuenta y comenzar a crear promociones para tu negocio.</p>

<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="background:#126748;border-radius:8px"><a href="https://www.ecocupon.cl/auth/confirm?token_hash={{ .TokenHash }}&amp;type=signup" style="display:inline-block;padding:14px 25px;font-weight:bold;color:#fff;text-decoration:none">Confirmar mi correo</a></td></tr></table>
<p style="font-size:13px;color:#52645d;line-height:1.6;margin:24px 0">Este acceso es personal, de un solo uso y vence automáticamente. Si no lo solicitaste, ignora este correo. Nunca compartas tu código o enlace.</p>
</td></tr><tr><td style="padding:20px 28px;border-top:1px solid #e0e6e3;font-size:13px;line-height:1.6;color:#52645d">¿Necesitas ayuda? <a href="https://wa.me/56979540471" style="color:#126748">Soporte por WhatsApp: +56 9 7954 0471</a><br><a href="https://www.ecocupon.cl" style="color:#126748">EcoCupon.cl</a> · Promociona tu negocio y conecta con tus clientes.</td></tr>
</table></td></tr></table></body></html>
```

## Reset Password

Asunto: Restablece tu contraseña · EcoCupon.cl

```html
<!doctype html>
<html lang="es"><body style="margin:0;background:#f4f6f5;color:#172b25;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f5"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border-radius:16px;border:1px solid #e0e6e3">
<tr><td style="padding:30px 28px 10px">
<img src="https://www.ecocupon.cl/apple-icon.png" alt="Logo EcoCupon.cl" width="44" height="44" style="display:inline-block;vertical-align:middle;border-radius:10px"> <strong style="font-size:22px;vertical-align:middle">EcoCupon.cl</strong>
<h1 style="font-size:26px;line-height:1.2;margin:28px 0 12px">Restablece tu contraseña</h1>
<p style="font-size:16px;line-height:1.6;margin:0 0 20px">Recibimos una solicitud para crear una nueva contraseña de tu cuenta.</p>

<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="background:#126748;border-radius:8px"><a href="https://www.ecocupon.cl/auth/confirm?token_hash={{ .TokenHash }}&amp;type=recovery" style="display:inline-block;padding:14px 25px;font-weight:bold;color:#fff;text-decoration:none">Crear nueva contraseña</a></td></tr></table>
<p style="font-size:13px;color:#52645d;line-height:1.6;margin:24px 0">Este acceso es personal, de un solo uso y vence automáticamente. Si no lo solicitaste, ignora este correo. Nunca compartas tu código o enlace.</p>
</td></tr><tr><td style="padding:20px 28px;border-top:1px solid #e0e6e3;font-size:13px;line-height:1.6;color:#52645d">¿Necesitas ayuda? <a href="https://wa.me/56979540471" style="color:#126748">Soporte por WhatsApp: +56 9 7954 0471</a><br><a href="https://www.ecocupon.cl" style="color:#126748">EcoCupon.cl</a> · Promociona tu negocio y conecta con tus clientes.</td></tr>
</table></td></tr></table></body></html>
```
