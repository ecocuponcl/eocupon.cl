# Condiciones de servicio versionadas y consentimiento

Estado: diseño pendiente de implementación y revisión jurídica. No activa cambios contractuales, correos, bloqueos ni modificaciones de producción. Prioridad: al cierre del producto, después de cerrar el onboarding y los recorridos RC1.

## Diagnóstico
/condiciones ya presenta un texto actualizado en julio de 2026. /auth/registro menciona aceptación por registro, pero no ofrece una aceptación explícita versionada y comprobable. Las rutas de Google OAuth y Flow deben contemplarse también. Se reutilizará lib/email/send.ts y el proveedor de correo existente, sin añadir servicios de pago. El texto vigente requiere revisar la cláusula de modificación unilateral, reembolsos, garantías, tratamiento de datos, identidad del proveedor y cancelación frente a la oferta comercial real.

## Experiencia
1. Antes de la contratación, mostrar condiciones completas, descargables o imprimibles y resumen de plan, precio total, moneda, periodicidad, renovaciones, cancelación y derechos. Separar privacidad y consentimiento de marketing; no obligar a aceptar marketing.
2. Casilla desmarcada por defecto: "He leído y acepto las condiciones del servicio, versión [versión]". Botón inequívoco. Validar aceptación en backend, no solo React. Login o autorización OAuth no implican aceptación contractual.
3. Guardar evidencia del usuario/comercio, fecha UTC, versión y hash del documento exacto aceptado, junto al contexto. Proporcionar una copia íntegra por correo de confirmación; guardar el historial descargable desde cuenta.
4. Un cambio se redacta como una nueva versión inmutable, con resumen de diferencias, clasificación, fecha de anuncio y fecha efectiva. Notificar por correo transaccional y panel con fecha clara. Objetivo operativo: ventana ordinaria de aviso de siete días; ampliar cuando corresponda legalmente o por contrato. El aviso no equivale a consentimiento.
5. Cambios esenciales (subida de precio, reducción de prestaciones, renovación, responsabilidad o derechos) requieren aceptación expresa. Sin aceptación, mantener las condiciones y el período ya pagados; ofrecer opciones claras para continuar o cancelar sin perjuicio indebido. No activar automáticamente nuevos cargos ni migrar suscripciones existentes. Si procede, aplicar solo al siguiente período aceptado mediante un flujo separado.
6. Cambios informativos o técnicos sin perjuicio se pueden programar según la política aprobada; documentar clasificación y mantener registro. Si no se puede determinar que no afectan derechos, tratar como material.
7. El usuario puede descargar su historial, revisar nueva versión y aceptar o rechazar. Correo fallido: reintentar; no fingir entrega ni consentimiento.

## Modelo técnico propuesto (no migrado)
- legal_documents: tipo, versión, cuerpo íntegro, SHA256, estado borrador/publicado, fecha publicación, fecha propuesta, clasificación y resumen; versión publicada inmutable.
- legal_acceptances: usuario, comercio autorizado, documento, timestamp servidor, contexto, identificador idempotente; evidencia append-only.
- subscription_agreements: snapshot exacto de oferta, importe total, periodicidad, impuestos, vigencia, documento aceptado y referencia al contrato; eventuales cambios no sobreescriben acuerdos anteriores.
- legal_notices/outbox: destinatario autorizado, documento/evento, estado, intentos, timestamps, error clasificado, idempotencia y referencia de entrega si el proveedor la devuelve. No confundir envío aceptado con entrega confirmada.
- RLS y permisos: lectura propia, publicación solo rol autorizado; persistencia mediante backend validado; sin secretos en logs; no coleccionar IP o identificadores innecesarios; definir retención y acceso.
- Job de avisos y correos con cola persistente y reintentos, reutilizando servicio actual. No bloquear acceso a historial, cancelación ni períodos ya pagados por silencio. Fecha y eventos gestionados en zona America/Santiago y almacenados UTC.

## QA y puertas de release
- Registro por correo y Google OAuth, consentimiento explícito y versión exacta; un usuario no puede aceptar por otro.
- Checkout: mostrar precio vigente y registrar acuerdo sin modificar Flow. Rechazo o consentimiento obsoleto no crea suscripción ni cobro.
- Aceptación repetida idempotente; evidencia y correo reproducen el texto aceptado; simular fallo de correo y reintento en entorno de prueba.
- Cambio programado, aviso 7 días, aceptación/rechazo/silencio, suscriptor existente y renovación: probar que no perjudica derechos ni modifica automáticamente cobros.
- Revocación/cancelación, recuperación de historial, RLS entre dos comercios y regresión en web/MCP.
- Revisar legalmente el texto final, impuestos, garantías y aviso aplicable antes de publicar. El propietario aprueba versión y fecha; no enviar avisos a clientes ni modificar Flow sin autorización.

## Referencias chilenas
- SERNAC, art. 12 A (consentimiento electrónico y confirmación escrita con copia íntegra): https://www.sernac.cl/portal/609/w3-article-52794.html
- BCN, artículo 16 (cláusulas abusivas y modificaciones unilaterales): https://www.bcn.cl/leychile/navegar?idNorma=1160403&idParte=10239838&idVersion=2022-04-25
- SERNAC, obligaciones de proveedores: https://www.sernac.cl/portal/618/w3-article-21568.html

Estas referencias orientan la implementación, no sustituyen revisión jurídica de la aplicación concreta a consumidores y empresas.
