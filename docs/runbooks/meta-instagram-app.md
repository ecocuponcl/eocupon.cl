# Integración oficial Instagram (@demo.motorepuestos) — preparación

Regla: no se crean conexiones falsas ni credenciales manuales; la integración
permanece deshabilitada públicamente hasta funcionar de extremo a extremo.

## Lo que ya existe en el producto (código verificado)

- Proveedor `instagram` en `/api/connect/[...path]/route.ts` (OAuth provider), con `start` (authorize con `config_id`), `callback`, `sync`, `disconnect` y `publish`.
- Authorize contra Meta con `META_APP_ID`/`META_APP_SECRET`/`META_CONFIG_ID`, habilitado solo con `META_CONNECT_ENABLED=true`; lectura de cuentas vía `me/assigned_instagram_accounts?fields=id,username`.
- Webhook Meta: verificación GET con `META_WEBHOOK_VERIFY_TOKEN` y validación de firma con `META_APP_SECRET`.
- Publicación: piezas JPEG del cupón + enlace con canal `instagram`; publicación manual soportada hoy; automática exige `ready("instagram")`.
- Gates de plan correctos: conectar Instagram exige Emprendedor+ (Tienda piloto cumple). El bloqueo actual no es de plan: es configuración de la app Meta pendiente.

## Intervención requerida del propietario (checklist)

1. Crear la **app en Meta for Developers** (tipo Business) y asociar la cuenta profesional @demo.motorepuestos a una página/negocio de Meta Business Manager.
2. Configurar **Instagram Login with Facebook Login** (o Login con Instagram según el producto vigente) con callback exacto:
   `https://www.ecocupon.cl/api/connect/instagram/callback`
   y URL de redirección válida del proveedor según `authorize()` en `lib/connect/providers.ts`.
3. Webhooks del producto: suscribir `https://www.ecocupon.cl/api/connect/instagram/webhook` con token de verificación (`META_WEBHOOK_VERIFY_TOKEN`) y campos mínimos.
4. Permisos mínimos solicitados: lectura de cuentas asignadas y publicación de contenido de la cuenta propia del comercio (por ejemplo `instagram_basic` + `instagram_content_publish` y los que Meta exija para el flujo elegido). Renovación por refresh token de larga duración ya contemplada por el proveedor interno; revocación disponible vía `disconnect` + retirar la app en Meta.
5. Revisión comercial de Meta (App Review) con caso de uso «publicar contenido en nombre del comercio que autoriza», pantalla de consentimiento `/oauth/authorize` y política de datos. Hasta aprobarla, no habilitar `META_CONNECT_ENABLED`.
6. Variables a fijar en Vercel al aprobar: `META_APP_ID`, `META_APP_SECRET`, `META_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN`, `META_CONNECT_ENABLED=true`.

## Criterio de cierre

Conectar la cuenta profesional desde `/integraciones` con OAuth real → sincronización que muestre `@demo.motorepuestos` → publicación de una pieza de imagen (y video cuando el canal lo permita) desde el panel → estado `published` con alcance consultable. Mientras tanto, el copy sigue ofreciendo compartir manualmente la pieza, sin prometer publicación automática.
