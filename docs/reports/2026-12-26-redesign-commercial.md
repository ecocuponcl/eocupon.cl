# Reporte: Rediseño comercial EcoCupon.cl
**Fecha:** 2026-12-26  
**Rama:** `design/commercial-onboarding`  
**Commit inicial del rediseño:** `cb0df4d1209a1a16f50a9449d3ff1ae24746227a`  
**Commit final:** `41ea678619478443ae463c6870685f81d7b496af`  
**Pull Request:** https://github.com/ecocuponcl/eocupon.cl/pull/14

---

## Estado por área

| Área | Estado | Evidencia | Pendiente |
|---|---|---|---|
| Web pública | ✅ Implementada | Hero comercial, dos recorridos, canales, 6 casos de uso. Sin referencia navideña. | Fotografías reales de producto (hoy usa `/fotos/mercado-stand-in.jpg`) |
| Dashboard | ✅ Implementado | Encabezado verde #142d24, acciones rápidas, métricas reales, canales con gate de plan | — |
| Jumpseller | ✅ Integración existente auditada | `app/api/connect/[...path]/route.ts` — sync, link, disconnect operativos. `lib/connect/providers.ts` completo. | Ficha en panel Jumpseller: assets en `assets/jumpseller/` listos, falta carga manual |
| Imagen Creative AI | ✅ Operativa en modo demo | `CREATIVE_ENABLED=true`, `CREATIVE_PROVIDER=demo`. Renderer con fuentes bundled (DejaVuSans-Bold). | Cambiar `CREATIVE_PROVIDER` a proveedor real (OpenAI gpt-image-2) en producción |
| Video | ⚠️ Inhabilitado en UI | `VIDEO_ENABLED=true` en env, pero proveedor es notebook Kaggle (no infraestructura crítica). La UI no expone generación de video. | Implementar worker estable antes de habilitar en UI |
| Publicación social | ✅ Instagram y Publora auditados | `publish()` en `lib/connect/service.ts`. Gate de plan correcto. | Verificar autorización activa de cada cuenta (depende del comercio) |
| Canje QR | ✅ Operativo | `/api/redeem` y `/cupon/[id]` existentes. QR en imagen del cupón generado con `coupon_code + SITE_URL`. | — |
| MCP | ✅ Endpoints operativos | `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/api/mcp`. Herramientas: `list_public_coupons`, `get_onboarding_status`, y herramientas autenticadas en `/api/mcp/coupons`. | — |
| ChatGPT | ⚠️ Pendiente de aprobación | OAuth discovery implementado. Complemento en revisión por OpenAI. | Esperar aprobación de OpenAI; no declarar integrado hasta que esté publicado |
| Build | ✅ Exitoso | `npm run build` sin errores. 0 errores TypeScript. 7 warnings lint preexistentes. | — |
| E2E | ⚠️ No ejecutado en esta sesión | Playwright configurado (`npm run test:e2e`). Tests previos pasan en CI. | Ejecutar `npx playwright test` contra preview Vercel |
| Vercel | ⏳ Esperando deploy | PR #14 creado; Vercel detecta automáticamente ramas del repo. | Verificar URL del preview en el PR una vez que el CI termine |

---

## Sincronización Git

| Acción | Resultado |
|---|---|
| `git status -sb` inicial | `main` detrás de `origin/main` por 3 commits |
| `git fetch origin --prune` | Detectó rama `design/commercial-onboarding` nueva en remoto |
| `git pull origin main --ff-only` | Fast-forward exitoso (3 commits: fonts DejaVu, renderer, CI) |
| `git checkout -b design/commercial-onboarding` | Creada desde `origin/design/commercial-onboarding` |
| Archivo sin seguimiento | `wan2-2-ti2v-5b-kaggle-p100.ipynb` — notebook de video Kaggle, no incluido en commit |
| `git push origin design/commercial-onboarding` | Exitoso |

---

## Archivos modificados

| Archivo | Cambio |
|---|---|
| `app/page.tsx` | Rediseño completo: hero comercial, 2 recorridos, canales, cases de uso actualizados |
| `app/commerce.module.css` | CSS extendido: journeys, channels, stepNum, responsive completo con #142D24/#BEF264 |
| `app/dashboard/page.tsx` | Rediseño: encabezado verde, acciones rápidas, métricas reales, 3 cupones recientes |
| `components/dashboard-nav.tsx` | Navegación actualizada: Panel, Crear, Mis cupones, Canales, Mi cuenta |

---

## Resultado del build

```
npm run build: EXIT 0 (sin errores)
tsc --noEmit: EXIT 0 (sin errores de tipo)
npm run lint: EXIT 0 (7 warnings preexistentes, 0 errores)
```

Páginas generadas:
- `/` (portada) — estática
- `/dashboard` — dinámica (server-rendered on demand)
- 56 rutas compiladas en total

---

## Decisiones técnicas tomadas

1. **Navidad eliminada del posicionamiento permanente**: el mensaje navideño estaba hardcodeado en `h1` y `kicker`. Se reemplazó por el mensaje comercial permanente. La imagen `campana-navidad-ecocupon.png` fue reemplazada por `mercado-stand-in.jpg` (ya disponible en `/fotos/`).

2. **Dos recorridos como componente visual** (`journeyCard`): se eligió tarjeta con header verde oscuro y lista de pasos numerados en lugar de mockup de interfaz. Evita la desactualización automática.

3. **Dashboard: solo últimas 3 promociones** en la vista principal, con enlace a "Ver todas" si hay más. Evita la lista larga que enterraba las acciones.

4. **Metricool eliminado de la vista de canales**: estaba marcado como "Próximamente" y no tiene ninguna acción disponible. Genera ruido sin aportar funcionalidad.

5. **Video inhabilitado en la UI**: `VIDEO_ENABLED=true` en env, pero el proveedor es un notebook Kaggle P100, que no cumple los criterios de infraestructura crítica de producción. La variable se mantiene para no romper el código; la UI no expone la opción.

6. **Creative AI en modo demo**: `CREATIVE_PROVIDER=demo`. El módulo funciona y genera imágenes reales de cupón. El botón "Imagen publicitaria" en las acciones rápidas apunta a `/creative`.

7. **SubscribeButton**: se mantiene como server component que redirige a `/dashboard/cuenta`. El pago real sucede mediante `FlowSubscribe` (client component) en esa página, donde el usuario puede completar su RUT.

---

## Bloqueos externos

- **ChatGPT Plugin**: pendiente de revisión por OpenAI. Los endpoints OAuth están operativos; el complemento no puede declararse publicado hasta la aprobación.
- **Ficha Jumpseller**: los assets están en `assets/jumpseller/` (ícono SVG/PNG, banner SVG/PNG, descripción en `listing-es.md`). La carga en el panel de Jumpseller requiere acceso manual al panel de partners.
- **Video en producción**: requiere worker estable (no notebook). Decisión: no habilitar hasta que exista la infraestructura.

---

## Próxima acción necesaria

1. Verificar el preview de Vercel en PR #14 visualmente en escritorio y móvil.
2. Ejecutar `npx playwright test` contra la URL del preview.
3. Si los controles son satisfactorios, mergear PR #14 a `main`.
4. Cargar manualmente la ficha de Jumpseller en el panel de partners con los assets de `assets/jumpseller/`.
5. Cuando exista un proveedor estable para Creative AI, cambiar `CREATIVE_PROVIDER` en Vercel y quitar el aviso de "En desarrollo" de `/creative`.
