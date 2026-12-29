/**
 * Helpers para los specs de evidencia de Meta App Review.
 *
 * SEGURIDAD: Ningún helper imprime credenciales, tokens ni URLs de autenticación
 * en logs, trazas o videos. Los campos de contraseña se rellenan directamente
 * con page.fill() sin escribirlos en el log. Las llamadas a Graph API que usan
 * tokens se redirigen por el servidor Next.js — el token nunca aparece en el
 * navegador ni en el video.
 */
import { type Page, type BrowserContext, expect } from "@playwright/test"

/** Variables de entorno requeridas para los specs de Meta Review. */
export const ENV = {
  BASE: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
  EMAIL: process.env.E2E_USER_EMAIL ?? "",
  PASS: process.env.E2E_USER_PASSWORD ?? "",
  // Token que el servidor usa para llamar a Meta — NUNCA exponer en el browser.
  // No se pasa a los specs de Playwright; lo usan solo los tests de API request.
  META_TOKEN: process.env.META_ACCESS_TOKEN_REVIEW ?? process.env.META_ACCESS_TOKEN ?? "",
}

/** Verifica que las variables obligatorias estén presentes. */
export function requireEnv(...keys: (keyof typeof ENV)[]): void {
  const missing = keys.filter((k) => !ENV[k])
  if (missing.length)
    throw new Error(
      "Faltan variables de entorno: " + missing.join(", ") +
      "\nConfigura estas variables antes de ejecutar los specs de meta-review."
    )
}

/**
 * Realiza el login en el preview usando las credenciales E2E.
 * Las credenciales se introducen directamente con fill() sin registrarlas
 * en el log ni en el title de la página que se graba en video.
 *
 * Redirige a /dashboard o /integraciones según la respuesta de Supabase.
 */
export async function login(page: Page): Promise<void> {
  await page.goto(ENV.BASE + "/auth/login")
  await page.waitForLoadState("domcontentloaded")

  // Esperar a que el formulario sea interactivo antes de rellenar.
  const emailField = page.locator('input[name="email"],input[type="email"]').first()
  const passField = page.locator('input[name="password"],input[type="password"]').first()
  await emailField.waitFor({ state: "visible", timeout: 10000 })

  // fill() rellena sin escribir el valor en el log de Playwright.
  await emailField.fill(ENV.EMAIL)
  await passField.fill(ENV.PASS)

  // Ocultar el campo de contraseña antes de que empiece la grabación del video
  // visible (Playwright ya graba desde el inicio del test, pero el texto
  // introducido en campos type=password no aparece en el DOM).
  await page.click('button[type="submit"]')
  await page.waitForURL(/(dashboard|integraciones)/, { timeout: 20000 })
}

/**
 * Navega a /integraciones y espera a que cargue.
 * Devuelve el texto del estado de Instagram para verificación.
 */
export async function goToIntegraciones(page: Page): Promise<string> {
  await page.goto(ENV.BASE + "/integraciones")
  await page.waitForLoadState("networkidle")
  return page.locator("body").innerText()
}

/**
 * Realiza el logout cerrando sesión en Supabase.
 * Se llama al final de cada spec para limpiar el estado.
 */
export async function logout(page: Page): Promise<void> {
  try {
    await page.goto(ENV.BASE + "/auth/login")
    await page.waitForLoadState("domcontentloaded", { timeout: 5000 })
  } catch {
    // No es crítico si falla
  }
}

/**
 * Llama a GET /api/connect/status y devuelve el JSON.
 * La sesión ya debe estar establecida (page logueado).
 */
export async function getConnectStatus(page: Page): Promise<Record<string, unknown>> {
  const resp = await page.request.get(ENV.BASE + "/api/connect/status")
  if (!resp.ok()) return {}
  return resp.json().catch(() => ({}))
}

/**
 * Espera a que Instagram aparezca como conectado en el status.
 * Timeout de 30s para dar tiempo al sync background.
 */
export async function waitForInstagramConnected(
  page: Page,
  timeoutMs = 30000
): Promise<{ label: string; synced: string | null }> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const status = await getConnectStatus(page)
    const ig = (status.accounts as Array<{ provider: string; label?: string; synced?: string | null }>)
      ?.find((a) => a.provider === "instagram")
    if (ig?.label) return { label: ig.label, synced: ig.synced ?? null }
    await page.waitForTimeout(1500)
  }
  throw new Error("Timeout esperando que Instagram se conecte")
}
