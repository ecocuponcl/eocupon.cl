# Publicación manual sin GitHub Actions

GitHub conserva el código y el historial. Vercel compila y despliega mediante
su integración Git: la rama de trabajo genera un preview; actualizar `main`
publica producción. No se ejecutan workflows de GitHub Actions para este
proceso. La antigua definición de CI se conserva en el historial del commit
`b0db887d7f1a90a0ee915fc9d606ae07b26d8dea`, en
`.github/workflows/ci.yml`, como referencia de las pruebas y su configuración.

## 1. Validar la revisión exacta en local

Desde un checkout de trabajo limpio, con Node 22 y pnpm 11:

```bash
git fetch origin
git status -sb
pnpm install --frozen-lockfile
pnpm verify:release
```

El comando ejecuta lint, TypeScript, build, y las regresiones de Creative, QR,
MCP, Publora, seguridad, planes y catálogo Jumpseller que antes ejecutaba CI.
Si falla alguna validación, se detiene. No ejecuta pagos, E2E, migraciones,
publicaciones ni operaciones sobre cuentas de clientes.

Utilizar configuración local/aislada; no copiar secretos de producción.
No continuar si una comprobación necesaria falla.

## 2. Probar funcionalmente

- Para E2E, preparar Supabase local o staging autorizado, jamás producción.
  Seguir [staging-e2e.md](./staging-e2e.md) y
  [las instrucciones de Playwright](../../e2e/README.md).
- Instalar Chromium una vez: `pnpm exec playwright install chromium`.
- Ejecutar `pnpm test:e2e` en el entorno aislado y consultar el informe con
  `pnpm test:e2e:report`.
- La prueba de pagos se ejecuta aparte y únicamente con Flow Sandbox y el
  proyecto de staging autorizado. Ver [staging-e2e.md](./staging-e2e.md).
- Registrar los resultados y las pruebas no ejecutadas; no declarar una suite
  aprobada si fue omitida.

## 3. Publicar

1. Subir la rama de trabajo y esperar que el preview de Vercel esté READY.
2. Verificar el commit exacto, recorrido comercial, navegación, recursos e
   integración que cambió. No crear datos reales durante el smoke test.
3. Confirmar que `main` no ha recibido cambios no incorporados. Resolver
   conflictos y repetir validaciones si es necesario; nunca forzar el push.
4. Tras aprobación, integrar la revisión validada a `main` y subirla. Vercel
   realizará su build de producción con sus variables existentes.
5. Confirmar READY, dominio `https://www.ecocupon.cl/`, commit desplegado y
   smoke test público. Si hay un incidente, usar el último despliegue
   productivo verificado de Vercel como rollback y registrar el motivo.

No modificar integraciones, configuración de seguridad, facturación,
variables de entorno o migraciones como parte de una publicación de interfaz.
