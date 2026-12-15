# Piloto: 30 días de EcoCupón Pro por invitación

El piloto está apagado por defecto. Al habilitarlo, /prueba permite:

1. Registrar o iniciar sesión con una cuenta de correo confirmado.
2. Crear y compartir un enlace de invitación por WhatsApp, la hoja de compartir del teléfono o copiarlo.
3. Una cuenta distinta y con correo confirmado abre el enlace y confirma la invitación. Una cuenta invitada solo acredita una invitación. La app no afirma que una red social haya publicado nada.
4. El titular solicita que se le envíe su cupón personal al correo verificado. El destino no se recibe del navegador. El canje requiere iniciar sesión en la misma cuenta con la misma dirección. El código vence 7 días desde su emisión inicial.
5. El titular activa 30 días de Pro sin tarjeta. No se crea una suscripción en Flow, no hay renovación automática y un plan de pago activo no se reemplaza. La prueba no se acumula y solo se otorga una vez por cuenta.

## Habilitación segura

- Usar una base aislada de pruebas y captura de correo; no usar ni la base de producción ni la de auto.ecocupon.cl para pruebas de escritura.
- Verificar el historial exacto de migraciones antes de aplicar solo el archivo terminado en _referral_trial.sql. Depende de auth.users y profiles existentes. No usar un push masivo de todas las migraciones de otras funcionalidades.
- Verificar que Supabase Auth exige confirmación de correo y que conserva el parámetro next en las URLs autorizadas de callback de este entorno.
- Solo después de verificar el esquema y el transporte transaccional, activar TRIAL_REFERRAL_ENABLED=true en ese entorno. Dejarlo inactivo en el resto. Añadir /prueba como CTA público solo al aprobar la campaña.
- Desactivar la variable para parar nuevas invitaciones, envíos y canjes. No borra los períodos de prueba ya concedidos.

## Prueba aislada

Construir la app con NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 y claves ficticias. Instalar @electric-sql/pglite fuera del proyecto y apuntar PGLITE_MODULE a su dist/index.js; ejecutar node scripts/test/referral-trial.mjs desde la raíz. La prueba usa PostgreSQL en memoria, una sesión simulada y captura el correo en un archivo temporal: no toca Supabase real, WhatsApp ni cuentas de clientes.

Pendiente antes de lanzar: probar registro y enlace de confirmación contra el proveedor real de Auth y entrega del cupón a un buzón de prueba autorizado. El límite de una prueba por cuenta no equivale a protección contra multicuenta; acordar un límite global de campaña si se abre al público.
