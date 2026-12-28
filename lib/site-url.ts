// URL canónica del sitio para generar enlaces compartibles (QR, links).
//
// Nunca usar window.location.origin para valores que se PERSISTEN (p. ej. la
// URL del QR que se guarda en coupons.generated_image_url): si el cupón se crea desde
// localhost, quedaría "localhost:3000" grabado en la BD y el QR compartido
// apuntaría a localhost.
//
// Separación de entornos:
//   - Producción: NEXT_PUBLIC_SITE_URL (dominio canónico).
//   - Preview/desarrollo: la URL propia del deployment (VERCEL_BRANCH_URL /
//     VERCEL_URL) cuando existe, o localhost. Así un despliegue de preview
//     nunca graba enlaces con el dominio de producción ni hereda sus
//     credenciales por variable compartida.
function resolveSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL
  const vercelEnv = process.env.VERCEL_ENV
  const deploymentUrl = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL
  if ((vercelEnv === "preview" || vercelEnv === "development") && deploymentUrl) {
    return ("https://" + deploymentUrl.replace(/^https?:\/\//, "")).replace(/\/$/, "")
  }
  return (configured || deploymentUrl
    ? (configured || "https://" + String(deploymentUrl).replace(/^https?:\/\//, ""))
    : "https://www.ecocupon.cl").replace(/\/$/, "")
}
export const SITE_URL = resolveSiteUrl()
