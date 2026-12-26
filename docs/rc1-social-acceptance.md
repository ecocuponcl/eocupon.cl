# RC1 — Distribución social (P1)
 
## Alcance
- Conexión Publora por API key propia del comercio, verificación GET de cuentas canalizadas, cifrado AES-GCM vinculado a propietario/proveedor/ID. Deshabilitada salvo PUBLORA_CONNECT_ENABLED=true. No usar clave global como credencial del comercio.
- Instagram directo: verificar propiedad, publicación pública y vigencia de la promoción antes de crear contenedor; no entregar imagen de promoción privada.
- La distribución de Creative es una capacidad diferente de la plantilla de cupón. No afirmar que una publicación usa Creative sin comprobar el archivo enviado.
 
## Puertas antes de habilitar en producción
1. El titular conecta su cuenta social en Publora y crea la clave desde su panel. No incluir la clave en chat, logs, repositorio o variables públicas.
2. En staging habilitar PUBLORA_CONNECT_ENABLED, conectar dos comercios distintos y verificar que ninguna credencial o cuenta se cruza. Rechazar claves inválidas, sin cuentas o repetidas.
3. Implementar el flujo documentado de medios (carga de imagen/video y confirmación de publicación) con identificador del proveedor, idempotencia, consentimiento explícito y estado verificable. No publicar en dos proveedores a la vez.
4. Para Instagram directo probar cupón privado, caducado y ajeno (sin llamadas Meta), y un cupón público propio con confirmación. Guardar ID del proveedor y comprobar post en Instagram.
5. Mantener video, scheduling Publora y publicación automatizada de Creative en P1 hasta que pasen E2E reales. No desplegar esta rama sin autorización.
 
Fuente oficial: https://docs.publora.com/endpoints/platform-connections y https://docs.publora.com/authentication.
