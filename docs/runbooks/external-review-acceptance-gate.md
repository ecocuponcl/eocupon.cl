# Gate de revisión externa — EcoCupon.cl (28/12/2026)

Este documento es una lista de aceptación, no una certificación. Las pruebas con escritura deben ejecutarse en una cuenta y tienda QA autorizadas, no en Tienda piloto. No activar servicios de pago, no publicar promociones reales y no exponer tokens ni credenciales en capturas.

| Control | Resultado esperado | Estado inicial |
| --- | --- | --- |
| URL pública de eliminación de datos | 200 sin sesión, instrucciones accionables, contacto, enlace desde privacidad | Implementación en esta rama; verificar preview |
| Desconexión Instagram | Se elimina conexión local, operación posterior rechazada; permiso retirado en Meta; publicación previa no se borra | Pendiente de prueba con rol autorizado |
| Solicitud de eliminación | Soporte valida titularidad, inventaría datos y tramita solicitud, confirma resultado | Pendiente de prueba operativa; no afirmar borrado automático |
| Consentimiento MCP | Autorización, identidad exacta, permisos, revocación y posterior rechazo, aislamiento entre dos cuentas | Pendiente de prueba independiente de extremo a extremo |
| Listado remoto MCP | Herramientas descubiertas en URL estable coinciden con ficha, esquemas y casos de evaluación | Kiro prueba 20 en preview; no declarar paridad de producción |
| Creative remoto | Foto válida, composición sin IA pagada, guardado privado, enlace público rechazado en borrador, historial, revocación | Kiro ejecuta regresión; esperar informe final |
| Video | Worker con heartbeat, reclamación, reintento y resultado, sin consumo pagado | No anunciar como herramienta MCP mientras no exista |
| Jumpseller | Instalar tienda QA, verificar catálogo, SKU, vinculación, desconexión y desinstalación | Catálogo piloto funciona; tienda QA y vídeo oficial pendientes |
| Meta | Login autorizado, selección cuenta profesional, permiso mínimo, publicación e insights en cuenta QA | Pendiente de grabación real y verificación de negocio |
| Entrega revisión | Cuenta de evaluación con datos propios, video real, ficha consistente y URL accesible | No marcar enviado/aprobado sin confirmación del portal |

## Evidencias
- Preview de Kiro observado READY: https://ecocupon-jndjbywk9-ecocupon.vercel.app (no equivale a producción ni a pruebas funcionales aprobadas).
- Fuente de las instrucciones del proveedor: https://developers.facebook.com/docs/resp-plat-initiatives/app-review/introduction y https://jumpseller.com/support/apps/.
- Antes del despacho OpenAI, revisar requisitos vigentes: https://developers.openai.com/apps-sdk/deploy/submission/
- Política y condiciones deben corresponder a las prestaciones activas y pasar revisión jurídica local. Esta rama describe datos de integraciones y agrega instrucciones; no implementa borrado automatizado ni acredita cumplimiento legal.

## Criterio de cierre
Registrar SHA, URL, fecha y resultado real de cada caso. Grabar recorridos en cuenta aislada y guardar las credenciales únicamente en el canal privado del proveedor. Si cualquier operación anunciada no se puede reproducir, corregirla o excluirla de la solicitud. No promover una preview con pruebas incompletas, migraciones no verificadas o configuración de producción distinta.
