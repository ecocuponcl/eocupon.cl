# 12 — Informe final de evidencias (congelación RC1)

Base aceptada: `6d52edc`. Entregable de congelación: commit de esta iteración.
Diff completo: `evidence/final-diff.diff` (129 líneas).

## Cobertura de los 12 puntos de la orden de congelación

| # | Punto | Estado | Documento / evidencia |
| --- | --- | --- | --- |
| 1 | Flow: idempotencia, fallos, pendiente vs confirmada, cancelaciones, cambio legítimo | ✅ (suite E2E bloqueada hoy por sandbox caído; ver limitación) | `01-flow-certification.md`; correcciones en `callback/route.ts` y suite |
| 2 | Migraciones: orden, aplicación, reversión | ✅ sin pendientes (local=remoto hasta `20261227200000`) | `02-supabase-migrations.md` |
| 3 | Dos cuentas demo aisladas (Emprendedor/Ecommerce) | ✅ creadas con planes vigentes | `03-demo-accounts.md` |
| 4 | MCP con tokens OAuth DCR vs JWT sesión | ✅ distinción certificada; DCR punta a punta queda como procedimiento con ChatGPT real | `04-oauth-dcr-certification.md` |
| 5 | Storefront MCP de Jumpseller en `/api/mcp` | ✅ 8/8 contra `4timerepuestos.cl/api/mcp`; corrige la conclusión del 404 | `05-jumpseller-storefront-mcp.md` + `evidence/storefront-mcp-*.json` |
| 6 | Preparación comercial completa/incompleta, foto, URL canónica, canje por plan | ✅ con datos reales (Motul incompleto; Cilindro completo) | `06-product-commercial-readiness.md` |
| 7 | Publicidad y limitaciones en web y MCP | ✅ denominación «Crear publicidad»; sin menciones públicas de Creative | `07-advertising-capabilities.md` |
| 8 | Privacidad: asistentes externos, consentimiento, revocación | ✅ sección añadida en `/privacidad` | `08-privacy-and-consent.md` |
| 9 | ZIP del complemento (5+3 casos, demo, OAuth, video) | ✅ ZIP generado y validado; video pendiente (titular) | `09-chatgpt-plugin-validation.md` + `ecocupon-plugin.zip` |
| 10 | Recorrido instalación/config Partners 2251 | ✅ guion operativo completo | `10-jumpseller-partners-2251.md` |
| 11 | Comandos de certificación manual | ✅ | `11-manual-certification-commands.md` |
| 12 | Diff final y evidencias | ✅ | `evidence/final-diff.diff` + JSONs de evidencia |

## Pruebas ejecutadas en esta iteración

- `pnpm lint` → 0 errores (6 warnings `<img>` preexistentes).
- `pnpm exec tsc --noEmit` → 0 errores.
- `pnpm build` → éxito (dos veces: normal y cloud-sandbox).
- `node --test tests/plans.test.mjs` → 12/12.
- Cloud-sandbox transaccional: A(500)/B(400)/C/E ✓ y flujo completo intentado
  (véase limitación).
- OAuth/RLS local y producción: JWT sesión vs consent (`42501`), PATCH/INSERT
  cruzados entre comercios bloqueados, 401 con token inválido.
- Storefront MCP tienda piloto: 8/8.
- `plugin.json`: 5 positivos/3 negativos; ZIP listado.
- Producción: `/api/mcp` público (2 tools) y `/api/mcp/coupons` privado (401
  sin Bearer); `flow_payments` = 0.

## Limitaciones y dependencias externas

1. **Flow sandbox caído**: `sandbox.flow.cl/api/*` responde 302 → sitio web
   (HTML); la suite E2E de pagos no puede re-ejecutarse hoy. Lógica cubierta
   por tests directos + evidencia documentada del 28-11 + producción sin pagos.
2. **DCR punta a punta** requiere la sesión real de ChatGPT del titular
   (procedimiento listo en `04`).
3. **Videos** (ChatGPT y Partners) pendientes de grabación por el titular;
   guiones y pipeline listos.
4. **Plan Ecommerce en Flow producción** aún no existe; se creará al primer
   uso vía `ensurePlan` ($29.900).
5. **Rotación según inventario definitivo** (`13-secrets-rotation.md`): el
   repositorio y su historial no contienen claves de API/service-role/JWT/OpenAI;
   solo quedaban contraseñas de cuentas demo, saneadas en este cierre. Los
   `.env.*` con secretos son archivos locales ignorados por git — rotarlos
   siguiendo el procedimiento antes de compartir el entorno de trabajo.
6. **DCR punta a punta** con ChatGPT real y videos: procedimientos y comandos
   listos (`04`, `14`).

## Congelado (P1 / experimental)

Video publicitario, publicación automatizada, Creative remoto por MCP, panel
Agencia. Sin cambios funcionales más allá de las correcciones de certificación.

## Ramas históricas eliminadas (referencias conservadas)

Eliminadas en la sesión de limpieza del 2026-12-27 (`git fetch --prune` +
`git branch -d`). Sus hashes permanecen accesibles por reflog; git no los
pierde salvo `gc --prune`.

| Rama | Último commit | Mensaje |
| --- | --- | --- |
| `design/commercial-onboarding` | `88cb475` | fix(auth): orientar al usuario ante enlaces usados o expirados |
| `fix/mcp-public-onboarding` | `3279a05` | feat: commit video Wan 2.2 work left in working tree |
| `rc1/security-hardening` | `1498296` | fix(rc1): integrate PR #12/#13 and harden OAuth, SSRF, Creative and CI |

Recuperación: `git checkout -b <nombre> <hash>` desde cualquier clon que tenga
el reflog vigente.
