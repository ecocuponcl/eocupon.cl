# Cierre local de Ecocupon

> Para la revisión posterior a `a69fa93`, prevalece [Homologación de 4Time](homologacion-4time.md). La evidencia anterior corresponde a su propia versión.

Base de revisión `ba35f4c` en `main`. Los cambios se prepararon en commits locales. No se ha desplegado esta versión. Para listar el cambio completo, ejecutar `git diff --name-status ba35f4c..HEAD`.

## Criterio para liberar

Mantener bloqueados los cobros, la publicación automática y los agentes con escritura hasta completar una homologación independiente. La demostración local con datos ficticios está separada del piloto 4Time. Antes de considerar una migración alojada, comparar el historial, las funciones, los permisos y los índices con el esquema de staging y tomar un respaldo verificable. Los cambios dejan intactas las filas históricas. La restricción de escrituras directas exige coordinar las nuevas rutas con el cambio de esquema.

## Verificación reproducible

Usar Node 26 o una versión con `module.registerHooks`. La suite transforma TypeScript en memoria y sustituye el marcador `server-only` solo en el proceso de prueba. Instalar los paquetes fijados por los lockfiles, incluidos los de `mcp`. Trabajar en una copia sin archivos de entorno reales. Las pruebas de base de datos eliminan únicamente su contenedor efímero y nunca reciben una URL externa.

```sh
pnpm exec tsc --noEmit --incremental false
pnpm exec eslint . --max-warnings=0
pnpm test
node scripts/test-commercial-model.mjs
node scripts/test-plan-gates.mjs
npm --prefix mcp test
bash tests/database.sh
pnpm build
```

El ensayo SQL usa PostgreSQL 17 de Supabase sin red, con el esquema inicial y la columna pública de Storage de su imagen oficial. Aplica todo el directorio de migraciones y ejecuta los casos de `tests/sql`. No reproduce el servidor de Auth, PostgREST ni el servicio de objetos. La prueba de fallo de activación instala un trigger temporal solo en el contenedor. Las carreras usan seis conexiones independientes. La prueba de dos comercios cubre perfiles, lectura, edición, canje, publicación, autorización de herramientas y Creative. Falta repetir todo por HTTP con identidades reales de staging.

Para probar el build sin tocar producción, usar variables ficticias y URLs locales para el sitio y Supabase, sin ninguna clave de servicio. Iniciar la app compilada con `ECOCUPON_MCP_ENABLED=true`. Con `PLAYWRIGHT_BASE_URL` apuntando a esa app, ejecutar Playwright sobre `acceso-login`, `validacion-registro`, `proteccion-dashboard` y `contratos-locales`. Los demás escenarios con escrituras requieren una base local de prueba y sus fixtures, además de `E2E_ISOLATED=1`.

## Decisiones y controles de operación

- **Flow**. La intención guarda el hash del token y una instantánea del importe. Solo un contrato vinculado puede otorgar derechos. Las suscripciones históricas sin instantánea dependen de la configuración actual. Confirmar precio final y tratamiento tributario antes de vender. Validar con [Flow](https://developers.flow.cl/en/api) los campos de factura pagada, la moneda, las fechas y el comportamiento al cancelar. El servidor rechaza discrepancias. Un importe o una identidad sin conciliar requiere revisión. No modificar manualmente un plan para ocultar un fallo.
- **Recuperación de pagos**. Revisar `flow_intents` en `creating` o `review` y comparar su UUID con `external_subscription_id` antes de reintentar una creación. Una respuesta de creación perdida requiere reconciliación con el proveedor. `flow_reconciliation` guarda una entrada por orden, sin datos de tarjeta. El cron de Connect intenta hasta cinco conciliaciones con suscripción identificada por ejecución. Los estados `contract` o sin identificador requieren investigación. El cron existente es diario. Se necesita una frecuencia y alerta acordes al tiempo de recuperación comercial. Revisar por separado pagos históricos sin `applied_at`. Confirmar en sandbox reenvío, cambio de precio, abandono, rechazo, renovación, baja y orden tardía. No hay un flujo nuevo de devoluciones o prorrateos.
- **Cupones**. El límite histórico es por instancia. El límite de campaña suma todas las instancias. El periodo se calcula en PostgreSQL con `America/Santiago`. El teléfono es opcional. Se normaliza como identificador de contacto, sin acreditar identidad. Sin teléfono se garantiza idempotencia por clave, sin prometer un canje único por persona. No se fusionaron registros anteriores. Conservar los enlaces individuales existentes. Revisar separadamente campañas en curso al cambiar de calendario.
- **MCP**. Una autorización válida exige firma comprobada por Supabase, usuario, cliente OAuth, emisor, expiración, audiencia y permiso registrado. La audiencia predeterminada es la URL del recurso privado. Solo usar `MCP_TOKEN_AUDIENCE` si corresponde a la audiencia específica del recurso emitida por Auth. No reutilizar audiencias genéricas. Confirmar este contrato con Codex y Kiro. Los clientes anteriores necesitan consentimiento explícito. Revocar en Mi cuenta bloquea las acciones de Ecocupon. Confirmar también la revocación y rotación de tokens en el emisor. `agent_actions` registra decisiones autorizadas, sin almacenar tokens. El historial no acredita el éxito final de cada acción externa.
- **Jumpseller**. Autorizar una tienda de pruebas, comparar SKU, variantes, stock, precio e imágenes y validar un catálogo de varias páginas, borrados, reintentos y revocación. El descuento se administra en Ecocupon. No se aplica automáticamente en el checkout. La sincronización periódica selecciona hasta diez cuentas por corrida.
- **Publora**. Cada comercio vincula su clave cifrada con `CONNECT_KEY`. Una clave de servidor solo puede vincularse sin entrada manual al UUID exacto de `PUBLORA_OWNER_ID`. No se solicitan de nuevo las autorizaciones sociales. Consultar destinos, aprobar la versión pública del cupón y verificar el canal. El envío adjunta la imagen y programa a dos minutos. Usar Verificar para actualizar el estado y luego consultar los resultados. Revisar manualmente estados `sending` estancados o `review` con el proveedor antes de repetir. El canal, el cupón y su versión identifican la reserva. Los topes de PostgreSQL siguen vigentes. Comprobar la descarga y aceptación real de medios según [Publora](https://docs.publora.com/endpoints/create-post).
- **Instagram directo**. Confirmar Meta, renovación o reautorización, publicación aprobada y recuperación del alcance. No considerar exitosa una entrega ambigua hasta comprobar el identificador remoto.
- **Email**. `OMNISEND_VISIBLE=true` permite configurar el proveedor en Integraciones. La cola queda vinculada a la cuenta y la instancia. Los canjes conservan su ID de evento. Un consentimiento de entrega incierta pasa a revisión. Las bajas de EmailOctopus continúan en los leads y no constituyen una baja cruzada entre comercios o proveedores. Validar bajas, rebotes, revocación de consentimiento y sincronización efectiva en listas de prueba antes de habilitar campañas.
- **Creative**. La reserva mensual conserva el calendario UTC de consumo del proveedor. Los formatos se finalizan juntos en SQL. Validar en Storage aislado la limpieza de cargas parciales, la revocación y la expiración. Los trabajos `reconciling` requieren verificar el consumo remoto. El modo demo se bloquea en Vercel Production. Wan2.2 y Kaggle permanecen externos.

## Aceptación de 4Time

Usar un SKU de prueba y dos comercios. Verificar autorización, catálogo, condiciones, precio, descarga de QR, medio aprobado, publicación en un destino de prueba, consentimiento opcional, canje y métricas. Conciliar visitas, reclamaciones y canjes por canal. Registrar diferencias entre canjes y ventas. Las credenciales reales, el estado de producción y la aprobación del proveedor quedan fuera de la evidencia local.

## Evidencia de la ejecución local

Código de aplicación probado en `fe9c1c9`. Los cambios siguientes solo amplían pruebas SQL y documentación.

| Verificación | Resultado |
| --- | --- |
| TypeScript sin emisión y ESLint con máximo cero advertencias | Ambos terminaron con código 0 |
| Build de producción aislado en Next.js 16.4.5 | 53 de 53 páginas estáticas, rutas dinámicas compiladas |
| Pruebas de aplicación | 19 aprobadas, 0 omitidas, incluido el callback HTTP con proveedores simulados |
| Modelo comercial y reglas de acceso | 53 y 23 comprobaciones sobre módulos reales, respectivamente |
| MCP mediante stdio | 2 pruebas con cliente SDK y servidor HTTP local |
| Playwright Chromium | 4 aprobadas contra el build aislado, sin sesión de comercio real |
| PostgreSQL | 40 migraciones, pruebas de facturación, permisos, canjes, campañas, marketing, publicaciones y Creative aprobadas |
| Dependencias de producción | Sin avisos reportados por los registros consultados después de actualizar Zod en MCP a 4.6.7 |

Los dos scripts comerciales independientes emitieron una advertencia de Node sobre detección del formato de módulos TypeScript. El mensaje de caída de RPC en la suite del limitador y el mensaje de conciliación pendiente de Flow corresponden a los errores controlados de las pruebas. No se hicieron cobros, publicaciones ni cambios externos.
