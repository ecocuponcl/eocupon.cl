/** @type {import('next').NextConfig} */
const SUPABASE_URL = "https://vwjdfyljacoxwabtfoco.supabase.co"

// En desarrollo, React/Next (Turbopack) usa eval() para stack traces y devtools.
// El CSP estricto de producción lo bloquea → "eval() is not supported".
// En producción NO añadimos unsafe-eval.
const isDev = process.env.NODE_ENV !== "production"
const CSP_SCRIPT_DEV = isDev ? " 'unsafe-eval'" : ""

// HMR de Turbopack/webpack-dev-server requiere WebSocket a localhost.
// Solo se inyecta en desarrollo para no relajar la política de producción.
const CSP_CONNECT_DEV = isDev ? " ws://localhost:* ws://127.0.0.1:*" : ""

// En staging local (Supabase CLI, http://127.0.0.1:54321) la URL de Supabase
// difiere de producción. Leemos NEXT_PUBLIC_SUPABASE_URL para incluirla en
// el connect-src del build generado en ese entorno.
// Si la URL es la misma que SUPABASE_URL (producción), no se duplica.
const RUNTIME_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? SUPABASE_URL
const extraSupabaseConnect = RUNTIME_SUPABASE_URL !== SUPABASE_URL
  ? ` ${RUNTIME_SUPABASE_URL} ${RUNTIME_SUPABASE_URL.replace(/^https:/, "wss:").replace(/^http:/, "ws:")}`
  : ""

const nextConfig = {
  outputFileTracingIncludes: {
    "/api/creative/**": ["./assets/fonts/DejaVuSans-Bold.ttf"],
  },
  images: {
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    // Detecta pérdida de red en navegaciones y Server Actions; expone el
    // hook useOffline de next/offline. Requiere next build para ser efectivo.
    // Docs: node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/useOffline.md
    useOffline: true,
  },
  async headers() {
    return [
      // ── Service Worker: nunca cacheado, CSP estricta ─────────────────────
      // Docs PWA: node_modules/next/dist/docs/01-app/02-guides/progressive-web-apps.md §8
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      // ── Pantalla offline: no indexar, no cachear en proxy ────────────────
      {
        source: "/offline",
        headers: [
          { key: "X-Robots-Tag", value: "noindex" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            // `includeSubDomains` añadido: fuerza HTTPS en cualquier subdominio
            // futuro que pueda aparecer bajo ecocupon.cl.
            value: "max-age=63072000; includeSubDomains",
          },
          // CSP conservadora: bloquea scripts de terceros no autorizados.
          //
          // 'unsafe-inline' en scripts se mantiene a propósito. La alternativa
          // (nonce + 'strict-dynamic') se implementó y se DESCARTÓ con
          // evidencia: `/`, `/precios`, `/auth/*`, `/condiciones` y
          // `/privacidad` se prerenderizan como estáticas, así que su HTML se
          // genera en el build sin nonce; el proxy sí mandaría un nonce en la
          // cabecera y, como 'strict-dynamic' hace que el navegador ignore la
          // lista de hosts, esos scripts quedarían bloqueados. Para usar nonce
          // habría que forzar esas rutas a dinámicas (perdiendo el prerender) o
          // usar hashes. Ver docs/designs/2026-11-09-egm-analisis-estructural.md.
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              `img-src 'self' data: blob: ${SUPABASE_URL} https://*.jumpseller.com`,
              "style-src 'self' 'unsafe-inline'",
              `script-src 'self' 'unsafe-inline' https://va.vercel-analytics.com${CSP_SCRIPT_DEV}`,
              "font-src 'self' data:",
              `connect-src 'self' ${SUPABASE_URL} ${SUPABASE_URL.replace("https://", "wss://")} https://va.vercel-analytics.com https://vitals.vercel-analytics.com https://oauth2.googleapis.com https://walletobjects.googleapis.com${CSP_CONNECT_DEV}${extraSupabaseConnect}`,
              "frame-ancestors 'self'",
              "base-uri 'self'",
              "form-action 'self'",
              "object-src 'none'",
            ].join("; "),
          },
        ],
      },
      // Next aplica el último header coincidente. Limitar cámara al validador.
      {
        source: "/dashboard/:id/validar",
        headers: [{ key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" }],
      },
      {
        source: "/dashboard/tarjeta-premios",
        headers: [{ key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), nfc=(self)" }],
      },
      {
        source: "/cupon/:id/activar/:instanceId",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ]
  },
}

export default nextConfig
