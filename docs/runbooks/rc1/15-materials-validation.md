# 15 — Validación de materiales de revisión (afirmaciones vs funcionalidad verificada)

Método: cada afirmación de los materiales se contrasta con la evidencia
ejecutada en `01`–`14` o se marca como pendiente externa. Nada se describe
como disponible sin verificación.

## Cobertura por material

| Material | Afirmación clave | Verificación |
| --- | --- | --- |
| `plugin-package/plugin.json` (+ ZIP) | 8 herramientas MCP privadas; OAuth DCR; 5 positivos/3 negativos; categoría Productivity; país CL | herramientas operativas (producción responde 401 sin Bearer, 2 públicas en `/api/mcp`); negativo de revocación alineado con comportamiento verificado (`42501`/401); ZIP listado |
| `assets/jumpseller/listing-es.md` | app gratuita; importe Ecommerce $29.900 «debe existir en Flow» como requisito pendiente | texto ya lo marca como pendiente: ✅ no afirma existencia |
| `docs/runbooks/video-openai-walkthrough.md` | guion 5+3 y pipeline FFmpeg | todos los pasos corresponden a herramientas reales; paso de revocación coincide con negativo 3 |
| `docs/runbooks/rc1/05…06` | Storefront MCP y estados completo/incompleto con datos reales | evidencias JSON capturadas del servicio real; sin promesas de foto donde `images:[]` |
| `docs/runbooks/rc1/07` | «Crear publicidad» solo en panel; `generation_via_mcp:false` | grep sin menciones públicas de Creative; `get_account.creative` lo declara |
| `/precios`, `/integraciones`, portada | importes IVA incluido ($9.000/$80.000/$29.900/$59.900 ref.); video/publicación como beta/pendiente | importes = Flow portal; ninguna superficie anuncia video automatizado ni Creative remoto |
| `/privacidad` | alcance de asistentes y revocación; revisar descripción de tokens y retención antes de enviar | refleja implementación (`mcp_oauth_read_v1` + consent) |
| `03-demo-accounts.md` | cuentas aisladas, contraseñas fuera del repo | saneado; 4/4 perfiles verificados vigentes y aislados por RLS |

## Declaraciones explícitamente NO hechas (correctamente ausentes)

Aprobación del directorio de ChatGPT; publicación de Partners; existencia del
plan Ecommerce en Flow producción; fotografía del Motul garantizada;
recuperación del video publicitario; publicación automatizada; panel Agencia
habilitado; DCR probado con cliente real.

## Correcciones de coherencia aplicadas en este cierre

- Contraseñas demo removidas del material versionado (`03`).
- Informe `12` corregido: los `.env.*` con claves son locales ignorados, no
  versionados (inventario definitivo en `13`).
- Diffs regenerados post-saneo y re-escaneados sin secretos.
