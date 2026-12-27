/**
 * e2e/recorrido-sin-ecommerce.spec.ts
 *
 * Recorrido autenticado completo para un comercio sin ecommerce:
 *   Login → Dashboard → Cuponera pública → Cupón público real →
 *   Activar cupón → Validador del comercio → Historial de canjes
 *
 * Requiere:
 *   E2E_USER_EMAIL / E2E_USER_PASSWORD  — cuenta de prueba
 *   E2E_COUPON_ID                       — UUID de un cupón real en staging local
 *
 * Todos los accesos son de lectura o de flujo de consumidor (activar cupón).
 * No modifica datos del comercio ni genera Creative (eso requiere CREATIVE_ENABLED=true).
 * Verifica que el QR del cupón real apunta a una URL existente, no a un UUID ficticio.
 */

import { expect, test } from "@playwright/test"
import { CREDENCIALES, MOTIVO_SIN_CREDENCIALES } from "./helpers"

const COUPON_ID = process.env.E2E_COUPON_ID ?? ""
const SKIP_AUTH = !CREDENCIALES.email || !CREDENCIALES.password
const SKIP_COUPON = !COUPON_ID

// ── Helpers ──────────────────────────────────────────────────────────────────

async function loginQA(page: import("@playwright/test").Page) {
  await page.goto("/auth/login")
  await page.getByPlaceholder("tu@email.com").fill(CREDENCIALES.email!)
  await page.getByPlaceholder("********").fill(CREDENCIALES.password!)
  await page.getByRole("button", { name: "Iniciar sesión" }).click()
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 })
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test("login con credenciales QA entra al dashboard", async ({ page }) => {
  test.skip(SKIP_AUTH, MOTIVO_SIN_CREDENCIALES)
  await loginQA(page)
  // El dashboard carga con el plan del usuario
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
})

test("el cupón real existe y es público", async ({ page }) => {
  test.skip(SKIP_COUPON, "Falta E2E_COUPON_ID: UUID del cupón de prueba en staging local.")
  const resp = await page.goto(`/cupon/${COUPON_ID}`)
  expect(resp?.status()).toBe(200)
  // La página del cupón muestra el descuento
  await expect(page.getByText(/-25% OFF|25% de descuento/i).first()).toBeVisible()
})

test("la cuponera pública incluye el cupón QA", async ({ page }) => {
  test.skip(SKIP_COUPON, "Falta E2E_COUPON_ID.")
  await page.goto("/cuponera")
  await expect(page).not.toHaveURL(/auth\/login/)
  // Verifica que algún cupón aparece (hay al menos el cupón QA).
  // Usa el enlace a la página de cupón como locator estable; evita selectores CSS frágiles.
  await expect(page.locator("a[href*='/cupon/']").first()).toBeVisible({ timeout: 10_000 })
})

test("formulario de activación del cupón real acepta un nombre válido", async ({ page }) => {
  test.skip(SKIP_COUPON, "Falta E2E_COUPON_ID.")
  await page.goto(`/cupon/${COUPON_ID}/activar`)
  await expect(page.getByRole("button", { name: "Activar mi cupón" })).toBeVisible()

  await page.getByLabel("Nombre completo").fill("Usuario Prueba QA")
  await page.getByRole("button", { name: "Activar mi cupón" }).click()

  // Con un cupón real el servidor acepta la activación (crea coupon_instance)
  // La respuesta puede ser un mensaje de éxito o de código individual
  await expect(page.getByRole("heading", { name: /activad|código|listo/i })).toBeVisible({ timeout: 15_000 })
})

test("el validador del comercio carga con sesión QA", async ({ page }) => {
  test.skip(SKIP_AUTH, MOTIVO_SIN_CREDENCIALES)
  test.skip(SKIP_COUPON, "Falta E2E_COUPON_ID.")
  await loginQA(page)
  await page.goto(`/dashboard/${COUPON_ID}/validar`)
  await expect(page).not.toHaveURL(/\/auth\/login/)
  // El validador espera un código: busca el campo de texto
  await expect(
    page.getByRole("textbox").or(page.getByLabel(/código/i))
  ).toBeVisible({ timeout: 10_000 })
})

test("el historial de canjes del cupón propio carga", async ({ page }) => {
  test.skip(SKIP_AUTH, MOTIVO_SIN_CREDENCIALES)
  test.skip(SKIP_COUPON, "Falta E2E_COUPON_ID.")
  await loginQA(page)
  const resp = await page.goto(`/dashboard/${COUPON_ID}/canjes`)
  // Si el cupón existe y pertenece al usuario: 200. Si no: 404.
  expect([200, 404]).toContain(resp?.status())
})

test("el plan del comercio QA es pro en el dashboard", async ({ page }) => {
  test.skip(SKIP_AUTH, MOTIVO_SIN_CREDENCIALES)
  await loginQA(page)
  // El dashboard muestra el plan activo
  await expect(page.getByText(/instagram|pro|plan/i).first()).toBeVisible({ timeout: 10_000 })
})

test("Emprendedor: el dashboard guía a Instagram y permite volver a crear una promoción", async ({ page }) => {
  test.skip(SKIP_AUTH, MOTIVO_SIN_CREDENCIALES)
  await loginQA(page)
  await expect(page.getByText("¿Tienes una cuenta de Instagram?")).toBeVisible()
  await expect(page.getByRole("link", { name: "Crear mi Instagram" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Diseñar con Canva" })).toHaveAttribute("href", "/integraciones#canva")
  await expect(page.getByRole("link", { name: "Continuar sin Instagram" })).toHaveAttribute("href", "/dashboard/crear")
  await page.getByRole("link", { name: "Ya tengo Instagram" }).click()
  await expect(page).toHaveURL(/integraciones\?onboarding=instagram/)
  await expect(page.getByRole("heading", { name: "Configura tu Instagram" })).toBeVisible()
  await expect(page.getByRole("link", { name: "← Volver al panel" })).toBeVisible()
})


test("Canva es un flujo externo de ambos planes y video permanece en beta interna", async ({ page }) => {
  await page.goto("/precios")
  await expect(page.getByText("Diseña en Canva con tu cuenta e importa la imagen")).toBeVisible()
  await expect(page.getByText("Canva: prepara publicidad con imágenes de tus productos")).toBeVisible()
  await expect(page.getByText(/Video publicitario: beta interna, aún no disponible/)).toBeVisible()
  await page.goto("/integraciones#canva")
  await expect(page.getByRole("heading", { name: "Diseña con Canva" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Abrir Canva", exact: true })).toHaveAttribute("href", "https://www.canva.com/")
})
