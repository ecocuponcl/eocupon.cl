export function GET() {
  return Response.json({
    id: "/mis-premios",
    name: "EcoCupon — Mis premios", short_name: "Mis premios",
    description: "Abre tus tarjetas guardadas y muestra el QR en el comercio.",
    start_url: "/mis-premios", scope: "/", display: "standalone", orientation: "portrait",
    background_color: "#ffffff", theme_color: "#123b31", lang: "es-CL",
    icons: [
      {src:"/icons/icon-192.png",sizes:"192x192",type:"image/png",purpose:"any maskable"},
      {src:"/icons/icon-512.png",sizes:"512x512",type:"image/png",purpose:"any maskable"},
    ],
  }, {headers:{"Content-Type":"application/manifest+json","Cache-Control":"no-cache"}})
}
