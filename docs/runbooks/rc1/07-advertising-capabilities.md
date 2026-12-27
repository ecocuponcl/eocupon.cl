# 07 — Capacidades y limitaciones de la publicidad (web y MCP)

Denominación comercial congelada: **«Crear publicidad»** (el botón del panel
dice «Crear pieza gráfica»; el módulo interno conserva el nombre Creative).
Ninguna superficie pública menciona «Creative» (verificado por grep sobre
`app/`).

## Web — qué se afirma y dónde

| Superficie | Afirmación |
| --- | --- |
| `/precios` | importes Flow IVA incluido (Emprendedor $9.000/mes · $80.000/año; Ecommerce $29.900/mes; Agencia $59.900 referencia sin cobro); composición automática no consume IA; Canva con cuenta propia; generación IA sujeta a plan/disponibilidad/saldo; publicación automatizada y video publicitario como beta interna sin CTA |
| `/dashboard` | pasos: foto/Canva/asistente externo; descarga, difusión manual y canje QR |
| `/integraciones` | «Crear publicidad» desde el panel; Canva como flujo externo sin inventar precios/logos/QR; no se anuncia generación por MCP |
| `/dashboard/mis-cupones` | botón «Crear pieza gráfica» (visible solo con `NEXT_PUBLIC_CREATIVE_ENABLED=true`) |

## MCP — qué declara el servidor

- Instrucción `initialize`: imágenes/publicidad **se preparan en el panel**;
  explícitamente prohibido prometer generación de imágenes, videos ni
  publicación automatizada desde MCP.
- `get_account.creative`: expone disponibilidad real (`image_dashboard_available`,
  `composition_local`, `external_import`, `catalog_photos`,
  `paid_generation_available`, `generation_via_mcp:false`,
  `video_dashboard_available:false`) — el asistente solo informa estado.
- `list_catalog`: estados de preparación por producto (foto de catálogo vs pieza
  publicitaria) con limitaciones explícitas.

## Congelado como P1 (no anunciado, sin CTA público)

Video publicitario (beta interna) y publicación automatizada (Instagram/Publora).
