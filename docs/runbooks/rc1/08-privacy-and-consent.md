# 08 — Privacidad, consentimiento y revocación

## Cambio aplicado

`/privacidad` (sección «Datos que recopilamos») incorpora el ítem **«Datos
accedidos mediante asistentes externos (MCP)»**: qué lee un asistente
autorizado (plan, cupones, métricas; creación de cupones según plan), quién y
solo del propio comercio; tokens en Supabase Auth/servidor, nunca en el cliente;
revocación desde las conexiones de la cuenta o por correo
(ecocupon.cl@gmail.com); sin compartir con terceros distintos del asistente
autorizado.

## Flujo de consentimiento y revocación (implementado)

1. El asistente registra cliente por DCR y redirige a `/oauth/authorize`.
2. `/oauth/consent` presenta alcance y plan; el comercio aprueba → consent con
   scopes; las lecturas MCP pasan por `mcp_oauth_read_v1`, que exige consent
   **activo** (sin él: `42501`).
3. Revocar el consent/token en Supabase Auth (o desconectar desde Integraciones
   para proveedores tipo Jumpseller/Instagram): la siguiente llamada MCP
   responde 401; sin datos residuales del comercio en el asistente.

## Verificación sugerida tras desplegar

- `curl https://www.ecocupon.cl/privacidad | grep -i "asistentes externos"` →
  presente.
- Caso negativo 3 del paquete del complemento (revocación → 401 sin datos).
