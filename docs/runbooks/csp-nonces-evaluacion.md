# Evaluación de CSP y nonces — decisión 2026-12-20

## Estado

Mantener la CSP actual, con `'unsafe-inline'` en `script-src` y `style-src`.
No incorporar nonces en esta etapa.

## Contexto técnico

- La CSP vive en `next.config.mjs` (headers estáticos por ruta `/(.*)`), no en el
  middleware (`proxy.ts`), con la motivación documentada en el propio archivo.
- `/`, `/precios`, `/planes`, `/condiciones`, `/privacidad`, `/contacto`,
  `/cupones`, `/creative` y las páginas de error se prerenderizan como HTML
  estático en el build (verificado en `.next/server/app/*.html`).
- Un nonce solo funciona si el HTML que lo declara se genera en la misma
  respuesta que la cabecera. Con rutas prerenderizadas, el HTML nace en el build
  sin nonce; el middleware no puede inyectarlo en contenido ya materializado.
- `'strict-dynamic'` agrava el problema: al presente, el navegador ignora la
  lista de hosts y confía solo en nonces/hashes, con lo que los scripts inline
  del prerender quedarían bloqueados en esas rutas.

## Alternativas evaluadas

| Alternativa | Coste | Beneficio |
|---|---|---|
| Nonces | Forzar a dinámicas las rutas públicas (perder prerender y TTFB) o particionar CSP por ruta | Ninguno hoy: no existe un vector de inyección conocido |
| Hashes de scripts inline | Mantener el allowlist por build y por ruta; se rompe con cualquier cambio de bootstrap de Next | Igual al anterior, con mantenimiento permanente |
| Mantener `'unsafe-inline'` | Ninguno | La CSP ya bloquea scripts de terceros no autorizados, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'` |

## Riesgo concreto evaluado

No se encontró un vector de XSS que `'unsafe-inline'` habilite:

- Toda la interpolación de datos de usuario pasa por React (escape automático).
- El upload de logos decide el tipo por bytes y rechaza SVG (documento con
  scripts) explícitamente para no alojar XSS en el dominio.
- `/api/leads` y el webhook de EmailOctopus validan y acotan todo input.
- El único host de script externo autorizado es `va.vercel-analytics.com`.

## Recomendación

1. No sacrificar prerender ni reestructurar rutas por adoptar nonces.
2. Si se quiere visibilidad sin riesgo, añadir en el futuro una directiva
   `report-uri`/`report-to` en modo solo-report y actuar solo si aparecen
   reportes reales de violación.
3. Reevaluar si Next ofrece nonces compatibles con prerender (p. ej. hash de
   scripts en build) o si alguna ruta dinámica nueva concentra riesgo.
