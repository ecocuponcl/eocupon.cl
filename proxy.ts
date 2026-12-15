import { updateSession } from '@/lib/supabase/middleware'
import { type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  return await updateSession(request)
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - manifest y Digital Asset Links (recursos públicos de instalación)
     * - favicon.ico (favicon file)
     * - images - .svg, .png, .jpg, .jpeg, .gif, .webp
     * Feel free to modify this pattern to include more paths.
     *
     * La CSP vive en `next.config.mjs`, no aquí: un nonce por respuesta no sirve
     * mientras haya rutas prerenderizadas como estáticas (su HTML se genera sin
     * nonce en el build). Lo comprobamos y está documentado ahí.
     */
    '/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest|\\.well-known/assetlinks\\.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
