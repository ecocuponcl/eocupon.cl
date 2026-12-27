# EcoCupon.cl — preparación revisión oficial (27/12/2026)

## Hechos verificados
- OpenAI Platform: borrador 1.2.0, dominio verificado, autorización MCP válida, 7 herramientas escaneadas, sin hallazgos de MCP. La solicitud NO está enviada.
- Pendiente en Review information: Reviewer credentials y Supporting content (Video walkthrough URL). La versión subida 1.2.0 no coincide con el paquete de repositorio 1.0.0: recuperar fuente exacta del ZIP de la Mac antes de reconstruir. Retirar promesa de Instagram automático si se congela para RC1.
- La cuenta oficial de email del revisor existe en Supabase producción, está confirmada, tiene plan Ecommerce activo sin fecha de vencimiento, 1 cupón privado y 0 tiendas conectadas. No se modificó su cuenta. No añadir catálogos de terceros ni secretos. Para demostrar catálogo, conectar una tienda de QA autorizada y verificar datos.
- Jumpseller Partners: app 2251, In Review, Not published, 2 instalaciones; la tienda ecocupon-connect-dev terminó su trial el 27/12. No contratar ni reactivar servicios pagados sin permiso. La descripción está bloqueada mientras se revisa; actualizar solo el archivo fuente, solicitar al proveedor instrucciones para corregir la ficha.

## Autenticación del revisor: nueva ruta existente /auth/login
- Entrar con enlace/código utiliza Supabase signInWithOtp, shouldCreateUser=false. No revela si una cuenta existe.
- Mantener el siguiente paso /oauth/authorize o /oauth/consent solo con authorization_id UUID válido y parámetros admitidos. Recuperación y prueba de onboarding conservadas. No aceptar next externo.
- Prueba real requerida antes de desplegar: en Supabase local o staging, plantilla Magic Link con {{ .Token }} (código), verificar que el código funciona y que la navegación vuelve al consentimiento OAuth. Si se usa el enlace predeterminado PKCE, abrir en el navegador que solicitó el enlace y comprobar retorno. En producción confirmar lista de redirect URLs y entrega efectiva del correo antes de declarar apto el método.
- No enviar código de prueba al buzón oficial de OpenAI fuera del proceso de revisión. No almacenar contraseñas en GitHub. Revisar plantilla en Dashboard, sin realizar cambios de producción no autorizados.
- Prueba local pura: node --test scripts/test-oauth-login-return.mjs. Añadir prueba autenticada end-to-end local con Supabase + Playwright desde navegador sin sesión.

## Guion de video real obligatorio (sin contraseñas ni tokens visibles)
1. Abrir ChatGPT > Plugins > Add custom MCP server; usar endpoint RC1 estable de prod, autorizar a comercio QA aislado. Mostrar consentimiento y cuenta correcta.
2. Prompt: "Muéstrame mi cuenta de EcoCupon y lista mis promociones." Evidencia de plan y cupones propios.
3. Prompt: "Crea un cupón de 15% para una campaña de prueba." Confirmar datos comerciales, conservar privado y mostrar ID. Abrir su detalle y dashboard.
4. Prompt: "Muéstrame el catálogo de mi tienda conectada y vincula ese producto al cupón." Solo con tienda de QA autorizada; comprobar mismo SKU, imagen real, URL, y propiedad. Si no hay tienda, mostrar error honesto y no fingir catálogo.
5. Consultar métricas del cupón y probar que un ID de otro comercio controlado por QA no entrega datos. Verificar rechazo de acción no permitida.
6. Revocar sesión/conexión y comprobar acceso denegado; reconectar si corresponde. Mostrar web con Creative e imagen aprobada solo como función web, no como capacidad MCP si no está expuesta.
7. Subir grabación real a una URL que el equipo de revisión pueda abrir sin datos privados ajenos. Registrar URL en Supporting content; no reutilizar video viejo ni render simulado.

## Go/no-go
- PR 17 sobre PR 14; verificar lint, tipos, build, suites locales, prueba OAuth real y cobertura de aislamiento. Pagos sandbox pendientes registrados, sin cambios de cobro.
- Después del despliegue autorizado, rescan de herramientas del servidor en OpenAI; corregir ZIP metadata y pruebas para que describan exactamente las herramientas remotas reales. Completar credenciales y video. No declarar enviado/aprobado/publicado sin confirmación del portal.
