/**
 * EcoCupon Service Worker — sw.js
 *
 * Estrategia de caché mínima y segura para PWA.
 *
 * REGLAS DE SEGURIDAD (no se pueden omitir):
 *   1. Las rutas de canje (/api/redeem, /dashboard/*/validar) NUNCA se cachean.
 *      Un canje reproducido desde caché podría mostrar una respuesta antigua
 *      (éxito falso) cuando el servidor ya rechazó la operación.
 *   2. Las rutas de pago (/api/flow, /flow, /pago, /checkout) NUNCA se cachean.
 *   3. Las rutas OAuth (/api/oauth, /oauth, /api/mcp, .well-known/oauth*)
 *      NUNCA se cachean: los tokens son de un solo uso.
 *   4. Las rutas de autenticación (/auth/*) NUNCA se cachean.
 *   5. Todas las API routes (/api/*) devuelven network-only: si hay falla de
 *      red, el cliente recibe un error real (no una respuesta obsoleta).
 *
 * ESTRATEGIA:
 *   - Shell estático (iconos, manifest): Cache-First con revalidación.
 *   - Página offline (/offline): precacheada durante la instalación.
 *   - Todo lo demás: Network-First; si falla, /offline para navegación.
 *   - API: Network-Only (sin fallback de caché).
 *
 * IMPORTANTE:
 *   Este SW no implementa push notifications; eso requiere VAPID keys.
 *   No usa workbox para evitar dependencias adicionales de build.
 *
 * Compatible con Next.js v16 App Router. No interfiere con el router RSC:
 * las navegaciones RSC usan el header `RSC: 1` y pasan al servidor siempre.
 */

const CACHE_VERSION = "v2"
const STATIC_CACHE  = `eco-static-${CACHE_VERSION}`
const OFFLINE_URL   = "/offline"

// Rutas que NUNCA deben cachearse (mutaciones, pagos, auth, tokens).
const NEVER_CACHE = [
  /\/api\//,
  /\/auth\//,
  /\/oauth\//,
  /\/api\/redeem/,
  /\/api\/flow/,
  /\/api\/loyalty/,
  /\/api\/wallet/,
  /\/api\/mcp/,
  /\/dashboard\/[^/]+\/validar/,
  /\/cupon\/[^/]+\/activar\/[^/]+/,
  /\/mis-premios/,
  /\/.well-known\/oauth/,
]

// Archivos estáticos del shell PWA precacheados en install.
const PRECACHE_ASSETS = [
  OFFLINE_URL,
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/manifest.webmanifest",
]

// ── Helpers ─────────────────────────────────────────────────────────────────

function isNeverCache(url) {
  const path = new URL(url).pathname
  return NEVER_CACHE.some(re => re.test(path))
}

function isNavigationRequest(req) {
  return req.mode === "navigate"
}

function isStaticAsset(url) {
  const path = new URL(url).pathname
  return (
    path.startsWith("/icons/") ||
    path.startsWith("/_next/static/") ||
    path === "/manifest.webmanifest" ||
    path === "/favicon.ico" ||
    path.endsWith(".png") ||
    path.endsWith(".svg") ||
    path.endsWith(".ico")
  )
}

// ── Install: precachear shell ────────────────────────────────────────────────

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(cache => cache.addAll(PRECACHE_ASSETS))
  )
  // Activar inmediatamente sin esperar a que el SW anterior libere clientes.
  self.skipWaiting()
})

// ── Activate: limpiar cachés antiguas ───────────────────────────────────────

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k.startsWith("eco-") && k !== STATIC_CACHE)
          .map(k => caches.delete(k))
      )
    )
  )
  // Tomar control de todos los clientes existentes.
  self.clients.claim()
})

// ── Fetch: estrategia por tipo de request ───────────────────────────────────

self.addEventListener("fetch", event => {
  const { request } = event
  const url = request.url

  // 1. Solo interceptamos peticiones a nuestro propio origen.
  if (!url.startsWith(self.location.origin)) return

  // 2. Solo GET/HEAD. POST/PUT/PATCH/DELETE van siempre a la red.
  if (request.method !== "GET" && request.method !== "HEAD") return

  // 3. NUNCA cachear rutas de pago, canje, auth, oauth, API.
  if (isNeverCache(url)) {
    // Network-only: si falla, el error llega al cliente (no silenciamos).
    return
  }

  // 4. RSC requests (header RSC:1): siempre a la red, no interferir.
  if (request.headers.get("RSC") === "1") return

  // 5. Activos estáticos: Cache-First.
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async cache => {
        const cached = await cache.match(request)
        if (cached) return cached
        const fresh = await fetch(request)
        if (fresh.ok) cache.put(request, fresh.clone())
        return fresh
      })
    )
    return
  }

  // 6. Navegaciones: Network-First; si falla, /offline.
  if (isNavigationRequest(request)) {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(STATIC_CACHE)
        return cache.match(OFFLINE_URL) ?? Response.error()
      })
    )
    return
  }

  // 7. Todo lo demás: Network-First sin fallback de caché.
  // (Incluye fetch de datos desde componentes cliente)
  event.respondWith(fetch(request))
})
