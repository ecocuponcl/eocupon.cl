# Piloto: 30 días de Ecocupon.cl por correo verificado

1. Elige Pro o Business en /precios o /prueba.
2. Inicia sesión con tu cuenta y confirma el correo si falta. No es obligatorio publicar ni invitar a otra persona.
3. Pide el cupón: se envía solo al correo verificado. El código es personal, vence en siete días y el plan elegido queda fijo hasta el vencimiento del cupón.
4. Canjéalo en /prueba. Recibes exactamente 30 días del plan elegido, sin tarjeta, sin Flow y sin renovación. Una prueba por cuenta; no se modifica un plan de pago activo.

## Habilitación segura

- Apagado por defecto. TRIAL_REFERRAL_ENABLED=true habilita rutas y CTA únicamente si también se define TRIAL_CAMPAIGN_LIMIT (entero de 1 a 9999). Define TRIAL_PILOT_EMAIL para probar con una sola cuenta. Para abrir la prueba al público, define TRIAL_PUBLIC_ENABLED=true; este flag deja de aplicar la restricción del correo piloto. El límite cuenta cupones vigentes reservados y pruebas activadas. Un cupón que expira sin canjear libera el cupo.
- Utilizar una base aislada y un buzón autorizado de prueba. No probar escrituras contra las bases ya usadas por producción. Verificar Auth confirmando correo y retorno de la sesión con el plan elegido.
- Verificar historial y aplicar en orden solo 20261215190911_ecocupon_referral_trial.sql y 20261215191121_ecocupon_trial_plan_precedence.sql. Esta última evita que la bienvenida de siete días enmascare el plan Business. No ejecutar en bloque otras migraciones.
- Comprobar transporte real con buzón autorizado y aprobar el tope de la campaña antes de abrirla.
- Desactivar la variable corta nuevas emisiones y canjes; no borra períodos ya concedidos.

## Prueba aislada

Construir con NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 y claves ficticias. Instalar @electric-sql/pglite fuera del proyecto y apuntar PGLITE_MODULE a dist/index.js; ejecutar node scripts/test/referral-trial.mjs desde la raíz. Usa PostgreSQL en memoria, sesiones simuladas y captura de correo, sin contactar Flow, WhatsApp ni clientes.
