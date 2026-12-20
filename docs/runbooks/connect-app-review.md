# EcoCupón Connect · Preparación de App Review

## Meta · aplicación EcoCupon de ecocupon.cl

Usar el caso de uso existente de Instagram y Unified Login. Seleccionar únicamente una cuenta profesional administrada por el comercio. Registrar el retorno HTTPS exacto en https://www.ecocupon.cl/api/connect/instagram/callback. Guardar el identificador de configuración en META_CONFIG_ID y el secreto en META_APP_SECRET de Vercel. Mantener META_CONNECT_ENABLED desactivado hasta validar con roles y restringir el piloto a cuentas autorizadas. La app en desarrollo no habilita el acceso de terceros.

### Justificación para revisión

- instagram_basic permite identificar la cuenta elegida y mostrar su usuario para evitar publicar en una cuenta equivocada.
- instagram_content_publish permite publicar una imagen de un cupón propio tras confirmación explícita del administrador. La publicación contiene la oferta, su enlace y un QR.
- instagram_manage_insights permite consultar el alcance de publicaciones creadas por EcoCupón. La interfaz distingue el alcance de Meta de las visitas, obtenciones y canjes medidos por EcoCupón.

Omitir anuncios y comentarios. No hay mensajería. Si el asistente exige instagram_manage_messages como permiso obligatorio para Unified Login, consultar con Meta antes de presentar la solicitud. No justificar funciones sin implementar.

### Recorrido para revisión y grabaciones

1. Proporcionar acceso de prueba por el canal privado de Meta, con un comercio y un cupón de demostración en el entorno de revisión. No incluir credenciales en el vídeo.
2. Mostrar inicio de sesión en EcoCupón, Integraciones, consentimiento y selección de la cuenta de prueba. Grabar el nombre devuelto y la última sincronización.
3. Seleccionar el cupón, abrir su vista previa, regresar, publicar y mostrar el diálogo de confirmación. Verificar la publicación en la cuenta de prueba.
4. Sincronizar una publicación con estadísticas disponibles. Mostrar el alcance y explicar la diferencia con los canjes.
5. Desconectar, verificar que ya no se puede publicar y retirar el permiso en las integraciones comerciales de Meta. Desconectar no borra publicaciones de Instagram.

Antes de solicitar acceso avanzado, revisar la política de privacidad, la vía de eliminación de datos, verificación del negocio y los vídeos por permiso. Sin aprobación mantener la aplicación en desarrollo. El acceso de sistema puede no tener vencimiento. Si se invalida, desconectar y volver a autorizar. No solicitar business_management para renovar automáticamente sin justificar ese permiso.

## Jumpseller Partners

Usar el código ecocupon-connect, apertura en pestaña nueva, URL https://www.ecocupon.cl/integraciones y retorno https://www.ecocupon.cl/api/connect/jumpseller/callback. Configurar la URL base de desinstalación https://www.ecocupon.cl/api/connect/jumpseller/uninstall. El proveedor agrega el ID. El adaptador usa firmas individuales de apps externas nuevas. Validar el retorno de state y el ID de tienda en pruebas antes de liberar el acceso. Los hooks de productos se registran mediante API.

Verificar la disponibilidad de una tienda de desarrollo en Partners. Habilitar la instalación del piloto para 4timerepuestos.cl solo tras validar la tienda destinataria. Solicitar read_store, read_products, read_hooks y write_hooks. La API de promociones tiene operaciones de escritura. El piloto no crea promociones en el checkout, no lee pedidos y no solicita esos permisos.
