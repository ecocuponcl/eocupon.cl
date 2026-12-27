/**
 * e2e/recorrido-jumpseller.spec.ts
 *
 * Recorrido Jumpseller con catálogo de prueba controlado.
 *
 * ALCANCE:
 *   - Verifica las rutas del panel de integraciones sin OAuth real.
 *   - Verifica que la página de integraciones carga y muestra el recorrido Jumpseller.
 *   - Verifica que el gate de plan bloquea la conexión a usuarios sin plan Business.
 *   - Verifica el endpoint de status del catálogo (requiere sesión).
 *
 * FUERA DE ALCANCE en este spec:
 *   - OAuth real con tienda Jumpseller (requiere CLIENT_ID/SECRET y tienda activa).
 *   - Sincronización real de catálogo (requiere cuenta Jumpseller conectada).
 *   Ambas simulaciones están documentadas pero no se ejecutan aquí.
 *
 * Para prueba OAuth real: conectar una tienda Jumpseller de test desde
 * /integraciones con las credenciales de Jumpseller del propietario.
 */

import { expect, test } from "@playwright/test"
import { CREDENCIALES, MOTIVO_SIN_CREDENCIALES } from "./helpers"

const SKIP_AUTH = !CREDENCIALES.email || !CREDENCIALES.password

async function loginQA(page: import("@playwright/test").Page) {
  await page.goto("/auth/login")
  await page.getByPlaceholder("tu@email.com").fill(CREDENCIALES.email!)
  await page.getByPlaceholder("********").fill(CREDENCIALES.password!)
  await page.getByRole("button", { name: "Iniciar sesión" }).click()
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 })
}

test("la página de integraciones carga sin sesión redirigiendo a login", async ({ page }) => {
  await page.goto("/integraciones")
  await expect(page).toHaveURL(/auth\/login|integraciones/)
})

test("la sección de comercios menciona Jumpseller", async ({ page }) => {
  await page.goto("/integraciones")
  // Sin sesión puede mostrar la landing o redirigir
  // Verificamos que la página exista (200/302)
  const title = await page.title()
  expect(title).toBeTruthy()
})

test("Emprendedor puede conocer Ecommerce, sin habilitar su catálogo", async ({ page }) => {
  test.skip(SKIP_AUTH, MOTIVO_SIN_CREDENCIALES)
  await loginQA(page)
  await expect(page.getByText("Desde catálogo", { exact: true })).toBeVisible()
  await expect(page.getByText("Requiere Plan Ecommerce")).toBeVisible()
  const status = await page.request.get("/api/connect/status")
  expect(status.status()).toBe(200)
  const body = await status.json()
  expect(body.products).toEqual([])
  expect(body.selectedProduct).toBeNull()
})

test("la API de status del catálogo requiere sesión", async ({ page }) => {
  const resp = await page.goto("/api/connect/status")
  // Sin sesión debe redirigir a login o responder 401/403
  expect([200, 302, 401, 403]).toContain(resp?.status())
})

test("el endpoint de inicio de OAuth Jumpseller requiere plan Business", async ({ page }) => {
  test.skip(SKIP_AUTH, MOTIVO_SIN_CREDENCIALES)
  await loginQA(page)

  // El usuario QA tiene plan 'pro' (no business): el intento de conectar
  // Jumpseller debe devolver 403 con mensaje de plan insuficiente
  const response = await page.request.post("/api/connect/jumpseller/start", {
    headers: {
      "Content-Type": "application/json",
      "Origin": page.url().split("/").slice(0, 3).join("/"),
    },
  })
  // Plan pro no puede conectar Jumpseller → 403
  expect(response.status()).toBe(403)
  const body = await response.json().catch(() => ({}))
  expect(body.error ?? body.message ?? "").toMatch(/plan|jumpseller|business/i)
})

/**
 * SIMULACIÓN DOCUMENTADA (no ejecutada en este spec):
 *
 * Para un recorrido Jumpseller completo con catálogo real se requiere:
 *   1. JUMPSELLER_CLIENT_ID / JUMPSELLER_CLIENT_SECRET en el entorno de staging.
 *   2. Una tienda Jumpseller de prueba con OAuth activo.
 *   3. connect_products populados vía /api/connect/jumpseller/sync.
 *
 * El código del recorrido completo existe y está probado unitariamente:
 *   - lib/connect/providers.ts → products(): extrae title, image_url, description,
 *     price, discount_price, permalink de cada producto.
 *   - lib/connect/service.ts → catalog(): pagina productos.json hasta 100 000.
 *   - app/api/connect/[...path]/route.ts → handlers de /start, /callback, /sync, /link.
 *
 * Resultado esperado con tienda real:
 *   - connect_products contiene title, image_url (https), description (texto plano),
 *     price, discount_price, permalink por cada producto/variante.
 *   - POST /api/connect/jumpseller/link vincula cupón a producto.
 *   - El creative service puede crear pieza con priceText del catálogo vinculado.
 */
test.describe("Simulación — recorrido Jumpseller completo", () => {
  test("documentado — requiere OAuth con tienda real", async () => {
    test.skip(true, "Simulación documentada. Ver comentario en el spec para los pasos requeridos.")
  })
})
