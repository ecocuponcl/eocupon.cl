import type { MetadataRoute } from "next"
import { SITE_URL } from "@/lib/site-url"

/**
 * Web App Manifest para EcoCupon.
 *
 * Next.js sirve este archivo en /manifest.webmanifest.
 * El TWA (Trusted Web Activity) generado por Bubblewrap lo referencia
 * automáticamente, siempre que start_url y los iconos coincidan.
 *
 * Para instalar como TWA:
 *   1. Generar el proyecto Android con Bubblewrap:
 *      npx @bubblewrap/cli init --manifest https://ecocupon.cl/manifest.webmanifest
 *   2. Añadir el SHA-256 del keystore en public/.well-known/assetlinks.json
 *   3. Ejecutar: npx @bubblewrap/cli build
 *
 * Los iconos maskable deben existir como archivos bajo public/icons/.
 * Usar https://maskable.app para verificar el área segura.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "EcoCupon — Cupones para tu negocio",
    short_name: "EcoCupon",
    description: "Crea cupones con descuento, compártelos por WhatsApp y fideliza clientes con tarjetas de premios.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#16a34a",
    lang: "es-CL",
    categories: ["business", "productivity", "shopping"],
    id: `${SITE_URL}/`,
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        // @ts-expect-error — purpose es válido en el estándar aunque el type lo omita
        purpose: "any maskable",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        // @ts-expect-error
        purpose: "any maskable",
      },
    ],
    shortcuts: [
      {
        name: "Tarjeta de premios",
        short_name: "Premios",
        description: "Configurar premios y escanear tarjetas",
        url: "/dashboard/tarjeta-premios",
        icons: [{ src: "/icons/shortcut-validar.png", sizes: "96x96" }],
      },
      {
        name: "Mis tarjetas guardadas",
        short_name: "Mis premios",
        description: "Abrir mi QR personal de premios",
        url: "/mis-premios",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Mis cupones",
        short_name: "Cupones",
        description: "Ver y gestionar cupones activos",
        url: "/dashboard/mis-cupones",
        icons: [{ src: "/icons/shortcut-cupones.png", sizes: "96x96" }],
      },
    ],
  }
}
