import type { MetadataRoute } from "next"
import { ECO_TWA_START_PATH } from "@/lib/twa"

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "EcoCupón",
    short_name: "EcoCupón",
    description: "Crea, comparte y valida los cupones de tu negocio.",
    lang: "es-CL",
    start_url: ECO_TWA_START_PATH,
    scope: "/",
    display: "standalone",
    background_color: "#F6FAF8",
    theme_color: "#0B4B43",
    icons: [
      { src: "/twa/ecocupon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/twa/ecocupon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/twa/ecocupon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
