# EcoCupón Android (TWA)

- Origen canónico: https://www.ecocupon.cl. El acceso inicial abre Mis cupones.
- Android package: cl.ecocupon.twa. No sustituye al piloto cl.ecocupon.piloto.
- El manifiesto y los iconos son públicos, sin sesión. Digital Asset Links asocia ese paquete y la huella pública del certificado dedicado a la instalación directa. La clave privada y la contraseña no son parte del repositorio ni del ZIP de fuentes.
- Si se distribuye con Play App Signing, verificar la huella que usa Google Play antes de modificar la asociación. No se incluyó un certificado genérico de depuración.
- La web de Vercel sigue ejecutando la sesión de Supabase y las mismas pantallas Next.js. La TWA no trae credenciales, otro backend, caché offline de vistas privadas ni un motor de canjes adicional.

## Aceptación

1. Verificar HTTP 200 sin redirección para /.well-known/assetlinks.json; comprobar Content-Type JSON y coincidencia exacta con la huella del APK instalado. Verificar también /manifest.webmanifest y sus dos iconos.
2. Abrir EcoCupón en Android. Sin sesión, inicia con el login habitual y debe volver a /dashboard/mis-cupones. Probar también el retorno con Google, si el comerciante lo usa.
3. Una vez autenticado, cotejar el mismo cupón visible en web y Android. Abrir el borrador de WhatsApp desde el menú del cupón; no enviar mensajes a terceros como parte de la prueba.
4. Para el paso de canje, usar solo un cupón y comercio de un entorno de prueba aislado. Activar, validar, confirmar y abrir el historial desde la web. Nunca usar una base de datos productiva para pruebas de escritura.

### Prueba en laboratorio

Compilar con NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54329, NEXT_PUBLIC_SUPABASE_ANON_KEY=fixture-anon-key, SUPABASE_SERVICE_ROLE_KEY=fixture-admin-key y NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3141. Instalar PGlite fuera del repositorio, apuntar PGLITE_MODULE a su dist/index.js y ejecutar node scripts/test/twa-acceptance.mjs. Usa un servidor de autenticación de prueba y PostgreSQL en memoria; no contacta cuentas de clientes ni entrega mensajes.
