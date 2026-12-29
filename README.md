# Ecocupon.cl

SaaS para comercios chilenos que generan cupones de descuento, los comparten por
link/QR y miden vistas y compartidos. El sitio público vive en
`https://www.ecocupon.cl`.

## Marca y comunicación

La marca visible es **Ecocupon.cl**: sin tilde y con .cl. La palabra común «cupón» conserva su tilde. Ecocupon.cl es la plataforma web principal; la APK Android es un acceso a la misma web. Conserva la URL canónica y los identificadores técnicos.

## Stack

- Next.js (App Router) + React + TypeScript
- Tailwind CSS 4 vía `@tailwindcss/postcss`
- shadcn/ui sobre Radix
- Supabase: auth SSR, Postgres con RLS, Storage
- Vercel + `@vercel/analytics`
- Gestor de paquetes: **pnpm**

## Getting Started

```bash
pnpm dev      # servidor de desarrollo
pnpm build    # build de producción
pnpm start    # servir build
pnpm lint     # eslint .
```

Abre [http://localhost:3000](http://localhost:3000) en el navegador.

## Publicación manual

Ejecuta `pnpm verify:release` antes de publicar. Consulta el [procedimiento manual de publicación](docs/runbooks/publicacion-manual.md) para las pruebas aisladas y la revisión del despliegue en Vercel. No se utiliza GitHub Actions en este proceso.

## Aprende más

- [Documentación de Next.js](https://nextjs.org/docs)
- [Supabase Docs](https://supabase.com/docs)
