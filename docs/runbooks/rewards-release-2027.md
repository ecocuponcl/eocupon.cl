# Tarjeta de premios — salida comercial y validación móvil

## Producto

- **Emprendedor:** programa de premios sin ecommerce: sellos por compra/visita, QR de inscripción, QR personal, validación manual y premio. Usa la suscripción existente, sin crear nuevos precios.
- **Ecommerce:** todo lo anterior y vinculación opcional a un producto del catálogo Jumpseller. El comercio comprueba el pedido pagado y confirma un sello. No hay canje automático de pedidos ni rebaja de precios.
- **Sin plan vigente:** acceso a la sección y consulta, pero no puede crear un programa nuevo. El backend y RLS conservan los límites del plan.
- La nueva tarjeta es una campaña con 0% de descuento y premio obligatorio; los cupones de descuento existentes conservan su modelo.

## Flujo

1. En el panel, elegir **Tarjeta de premios**.
2. Configurar comercio, título, meta (2–30 compras), premio y reglas. Publicar.
3. Compartir o imprimir el QR de inscripción. Opcionalmente grabar una etiqueta NDEF vacía con el enlace público. No escribir el QR personal en una etiqueta pública.
4. El cliente se inscribe y guarda la tarjeta en **Mis premios**, disponible desde el enlace de recuperación, o en Wallet si la integración está configurada. Los enlaces personales son capacidades privadas; no se recuperan por número de teléfono.
5. El comercio abre **Escanear y sellar**, escanea el QR personal o ingresa su UUID y confirma la compra. El pre-check valida el programa y dueño; el canje se procesa mediante la RPC existente.
6. Al completar la meta, confirmar que se entregó el premio. El reinicio atómico impide entregar dos veces por el mismo ciclo de una tarjeta nueva. Los sellos se consultan en vivo.
7. En Ecommerce, vincular producto desde el catálogo sincronizado. La asociación no comprueba ni acredita el pedido automáticamente.

## Móvil

- La aplicación web instalada y el TWA Android existente compartirán las rutas una vez desplegadas en HTTPS. Se actualiza el manifiesto del comercio con acceso rápido a premios.
- La cartera del consumidor dispone de un manifiesto independiente (inicio en `/mis-premios`). Se puede instalar desde un navegador compatible. La recuperación local no se sincroniza entre dispositivos ni guarda sellos offline.
- En Android compatible, Web NFC graba un tag NDEF con el enlace de inscripción, previa autorización y contacto físico; un dispositivo sin NFC usa el QR impreso. Este modo no convierte el celular en tarjeta contactless.
- El próximo desarrollo para acercar el celular del consumidor al lector es Android nativo HCE (`HostApduService` + lector ISO-DEP/AID + token limitado/de un solo uso + autorización del comercio). Requiere el proyecto Android real, claves de firma existentes y hardware de prueba. El TWA por sí solo no emula una tarjeta. No se debe reemplazar el APK existente con uno firmado con otra clave.
- Referencias técnicas oficiales: https://developer.chrome.com/docs/capabilities/nfc y https://developer.android.com/develop/connectivity/nfc/hce.

## Promoción controlada (sin GitHub Actions)

No aplicar directamente a ecobase de producción. No publicar cambios hasta verificar los siguientes pasos.

1. Confirmar que main todavía contiene el commit base indicado en el parche. Aplicar el commit y comprobar `git status`.
2. `pnpm install --frozen-lockfile`; `pnpm exec tsc --noEmit`; `pnpm build`; `node --test tests/rewards-qr.test.mjs tests/plans.test.mjs`.
3. En Supabase local/staging aislado, comparar restricción `coupons_discount_percentage_check`, RPC `redeem_coupon`, grants y RLS con el esquema real. Aplicar únicamente la migración 20270101150000 previa copia de seguridad. La prueba PGlite valida sintaxis y reglas sobre tablas mínimas; no reemplaza la prueba de integración.
4. Prueba con comercio Emprendedor, comercio Ecommerce conectado, cuenta sin plan y comercio B. Crear tarjeta 0%, inscribir consumidor, abrir Mis premios, validar QR, confirmar sellos exactamente hasta la meta, volver a escanear una completa, entregar y reiniciar, verificar aislamiento de comercio B y reintentos de canje. Repetir con cupón de descuento normal. Verificar producto asociado, sin descuento ni sellos automáticos.
5. Revisar visualmente en Android/iPhone; probar cámara real, NFC con un tag vacío compatible, y Wallet si sus credenciales están configuradas. Revisar que la cámara no se habilite fuera del validador.
6. Solo con el resultado anterior, planificar migración compatible a producción y despliegue manual coordinado de main. Revisar redenciones, accesos y navegación. No habilitar NFC de emulación ni publicar un APK nuevo hasta prueba física.
7. En la Mac, abrir el proyecto TWA que ya firma la APK instalada, actualizar desde el manifiesto publicado, conservar applicationId/keystore, subir versionCode y versionName, compilar y verificar firma. Instalar como actualización en el dispositivo real. No se ha generado ni firmado APK desde esta copia de código.

## Próximas iteraciones

- Regalo de bienvenida configurable con registro verificado, eventos de entrega de premio e indicadores de frecuencia real.
- Identidad y recuperación segura entre dispositivos, evitando duplicados por inscripción.
- Sellos por pedidos pagados de Ecommerce: webhook autenticado por comercio, identificación de consumidor y pedido, cancelaciones e idempotencia por pedido.
- HCE Android y lectores compatibles solo después de validar el QR como proceso comercial.

## Evidencia de esta implementación (01-01-2027)

- Base Git: `02c3f0d` de main.
- Build de producción y TypeScript: correctos; advertencias de themeColor preexistentes.
- 16 pruebas Node: 12 de precedencia de planes, 3 de QR/almacenamiento y 1 de migración con PostgreSQL WASM (fixture de esquema mínimo).
- Prueba HTTP con backend simulado: 200 para administración, inscripción, QR personal, cartera móvil, manifiesto y validador; cámara permitida solo en validador.
- Prueba Chromium en escritorio (1280px) y móvil (393px): navegación lateral, catálogo simulado, sin scroll horizontal, QR generado, guardar y quitar tarjeta. El comercio y cliente son datos ficticios.
- No se ejecutó against ecobase real, ni se verificaron Jumpseller real, cámara física, NFC, Wallet o firma APK.

## Release Android desde la Mac

Se recuperó el código histórico de TWA 0.1.2; la copia Android más reciente (0.1.4) permanece en la Mac. No se reemplaza con código histórico. El nuevo script usa el proyecto real con el mismo paquete, aumenta la versión, añade los accesos rápidos de premios, conserva la firma original y comprueba el certificado publicado en Digital Asset Links. Requiere SDK 36.0.0, JDK Android Studio, proyecto TWA y el almacén original local; jamás se versiona la llave.

`scripts/release-android-twa.sh /ruta/a/proyecto-twa 0.1.5 build`

Después de instalar y comprobar la APK en el dispositivo, con main limpio y sincronizado:

`scripts/release-android-twa.sh /ruta/a/proyecto-twa 0.1.5 publish`

El release se crea solo con APK válida, mismo paquete y certificado. La interfaz web se puede publicar antes de migrar ecobase: el botón de creación 0% permanece deshabilitado hasta que la RPC de disponibilidad confirme el trigger de seguridad. No se ejecuta ninguna migración de producción desde este script.
