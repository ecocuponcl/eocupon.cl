# RC1 · lanzamiento comercial y onboarding (iteración 04)

Fecha: 26 de diciembre de 2026. Alcance: propuesta en rama de desarrollo; no autoriza merge a main, despliegue de producción, gastos adicionales ni publicación externa.

## Promesa de producto
Convierte una oferta de tu negocio en publicidad profesional con QR y enlace, compártela y mide visitas y canjes registrados. El cupón es la oferta, Creative es su publicidad, una publicación es su distribución y una métrica es un evento confirmado. No equiparar clics con ventas ni prometer resultados comerciales no comprobados.

## Primer valor por escenario
| Cliente | Entrada | Recorrido |
| --- | --- | --- |
| Tienda Jumpseller | OAuth tienda con plan compatible | Importar catálogo y verificar nombre, SKU, descripción, imagen, precio, stock y referencia. Seleccionar producto. Definir beneficio y condiciones. Crear cupón. Usar la foto original en Creative; revisar y descargar. QR lleva al cupón EcoCupon, después puede seguir a tienda. No modifica checkout, stock o precio. |
| Vendedor multicanal (Mercado Libre, Falabella, Google, otros) | Si su fuente está en Jumpseller, sincronizar allí; si no, web manual | Usar registros reales disponibles o cargar foto propia, descripción, precio y enlace autorizado. No prometer conexión nativa con otros marketplaces ni ventas automáticas. |
| Comercio local / servicio | Web, asistente autorizado o CLI | Identidad, foto opcional propia, oferta, condiciones y vigencia. Crear cupón y publicidad; compartir enlace/QR. El comercio registra el canje en EcoCupon. No exige ecommerce. |
| Promoción general | Mismo formulario | Identidad comercial, beneficio y condiciones; producto no obligatorio. |
| Consumidor | Enlace o QR público | Consultar condiciones/vigencia y obtener cupón sin instalar un asistente. El comercio valida el canje. |

## Cuatro entradas, un backend
- Web: registro/login → cuenta → crear promoción desde /dashboard/crear → Creative → revisión → descarga y enlace → métricas. Sin créditos de imagen al guardar cupón.
- ChatGPT: custom MCP server de desarrollo con OAuth, URL https://www.ecocupon.cl/api/mcp/coupons. Escaneo, autorización, descubrimiento, conversación nueva. No confundir prueba con aprobación de directorio.
- Claude Web/desktop: conector personalizado Web, URL comercial y autenticación cuando se solicite. Claude Code: `claude mcp add --transport http ecocupon https://www.ecocupon.cl/api/mcp/coupons`, `claude mcp list`, `/mcp` para autenticar y comprobar.
- Codex CLI: `codex mcp add ecocupon --url https://www.ecocupon.cl/api/mcp/coupons`, `codex mcp login ecocupon`, `codex mcp list`. Otros clientes: HTTP remoto y OAuth con descubrimiento; si no son compatibles, web.

El endpoint público https://www.ecocupon.cl/api/mcp es lectura de promociones públicas sin login. No gestiona comercios. Para gestionar promociones, usar las siete herramientas realmente descubiertas y respetar el plan; confirmar antes de crear y especificar is_public=false durante QA. Creative se continúa en dashboard hasta certificar herramienta remota. Evitar publicación mediante plantilla básica como demostración Creative.

## Evidencia de la iteración 04
- Producto de prueba aislado en la tienda de desarrollo EcoCupon Connect Dev: [admin del producto 1236062030](https://ecocupon-connect-dev.jumpseller.com/admin/cl/products/v2/edit/1236062030).
- SKU ECO-RC1-DEMO-001, botella reutilizable verde 500 ml, CLP 9990, stock 10; texto indica explícitamente ficticio, ilustrativo, no disponible para venta real.
- Foto de catálogo original ilustrativa de 1000 × 1000: persistió después de guardar y recargar el administrador. URL de la fotografía confirma mismo archivo en Supabase: https://images.jumpseller.com/store/ecocupon-connect-dev/1236062030/ecocupon-demo-botella-catalogo.jpg?1798319189
- Consulta de lectura en Supabase EcoCupon (connect_products por SKU) verificó título, SKU, precio, stock, descripción completa, image_url coincidente y permalink. No se editó la base directamente.
- El dashboard perdió la sesión durante la comprobación; faltan selección autenticada en formulario, imagen Creative desde ese producto y validación del QR/canje de esa nueva pieza. No se gastó crédito ni se publicó externamente en esta iteración.
- El producto es una prueba en tienda de desarrollo, no una campaña comercial ni feed de marketplace certificado. La existencia de otros canales en una tienda no implica una integración directa EcoCupon.

## Cierre P0 y criterio de lanzamiento
1. Unificar PR de seguridad/OAuth y onboarding comercial (revisar #12, #13, #14 y cambios posteriores; no fusionar ciegamente). Verificar build, preview, regresión, permisos y secretos separados.
2. Certificar con comercios A/B aislados: prueba OAuth ChatGPT, Claude web, Codex, Claude Code y web; usuario incorrecto o token revocado/expirado no accede. Verificar metadata, discovery, 401/WWW-Authenticate, scopes, audience/resource, PKCE y renovación.
3. Ejecutar dos recorridos completos: producto Jumpseller con fotografía anterior y oferta propia (servicio o promoción general). Validar identidad, descuento, condiciones, vigencia, imagen, QR exacto, enlace clicable, persistencia, descarga, canje y métricas. Validar imagen original en Creative, sin alterar datos comerciales, y balance/registro de coste por comercio. Reintentos idempotentes.
4. La creación del cupón desde asistente debe recuperar cupón exacto y su enlace público; verificar en DB y dashboard; confirmar antes de escritura/publicidad. No habilitar acciones no certificadas.
5. Preparar revisión oficial: documentación de aplicación, identidad y dominio, privacidad, soporte, nombre/descripción, ZIP si requerido por el flujo vigente, escaneo, demostración grabada y casos positivos/negativos (al menos cinco positivos y tres negativos como base QA). Verificar requisitos vigentes en el portal y el estado oficial; enviado no implica aprobado; aprobado no implica publicado.
6. Medir embudo con eventos existentes o instrumentación mínima revisada: registro, conexión autorizada, primera promoción válida, primera creatividad utilizable, primera descarga/compartición verificable, visualizaciones, obtenciones y canjes. No inventar eventos, métricas de conversión, precios, tarifas o ahorro. Objetivo propuesto: primera pieza compartible en menos de 10 minutos, a medir con usuarios.
7. P1: video, publicación automatizada (Publora/Instagram) y otras conexiones directas de catálogo. Manual debe seguir operativo. No retrasar revisión ChatGPT por P1. No anunciar automatización ni Instagram Creative hasta confirmar proveedor y media_id real.

## Referencias oficiales para verificar antes de envío
- https://developers.openai.com/api/docs/guides/custom-mcp-server
- https://developers.openai.com/codex/mcp/
- https://support.claude.com/en/articles/11176164
- https://code.claude.com/docs/en/mcp

La revisión comercial y los tests autenticados reales siguen siendo puertas de release, no resultados declarados.


## Comercialización de Agencia (P2)
- Los planes públicos actuales son Instagram y Jumpseller, con cobro mediante Flow, y Agencia, por consulta con habilitación pendiente. `free` es un estado interno sin suscripción, no una oferta pública. La prueba es temporal.
- No cambiar montos, IDs, periodicidad, credenciales ni suscripciones de Flow. Precios de Instagram y Jumpseller en /precios deben usar los mismos importes configurados en FLOW_PLANS que /dashboard/cuenta. Valores por defecto: CLP 9.000 y 29.900 mensuales; Agencia CLP 59.900/mes de referencia, no disponible para cobro automático. Confirmar total real en Flow y tratamiento tributario antes del release (ver docs/runbooks/precios-iva.md); no cambiar IVA ni cobros sin decisión del propietario.
- Página de precios, portada e integraciones presentan Agencia como evolución en preparación: multiempresa con seguridad, coordinación de MCP independientes, investigación, Search Console, Analytics e informes. No se promete disponibilidad ni costes de terceros incluidos; no se agregan permisos ni se habilita contratación automática.
- Agencia sigue P2 y no bloquea RC1. El titular autoriza cada propiedad externa por separado; usar lectura mínima y no reenviar credenciales ni confundir ventas con visitas o canjes.
