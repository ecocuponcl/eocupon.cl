import { expect, test } from "@playwright/test"

test("la portada muestra la oferta, galería interactiva y acceso de registro", async ({ page }) => {
  const response = await page.goto("/")
  expect(response?.status()).toBe(200)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Tu próxima promoción, lista para compartir/)
  const cta = page.getByRole("link", { name: "Crear mi primera promoción" }).first()
  await expect(cta).toHaveAttribute("href", /^(\/auth\/registro|\/prueba\?plan=pro)$/)
  await page.getByRole("button", { name: "Historia" }).click()
  await expect(page.getByRole("button", { name: "Historia" })).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByAltText("Borrador vertical de publicidad para historias")).toBeVisible()
  await expect(page.locator("video")).toHaveAttribute("src", "/marketing/ecocupon-vertical.mp4")
  await page.getByText("¿Necesito una tienda online?", { exact: true }).click()
  await expect(page.getByText("No. Puedes usar tus fotos y datos de productos o servicios y compartir las promociones en tus canales.")).toBeVisible()
  expect((await page.request.get("/favicon.ico")).status()).toBe(200)
})

test("la portada se adapta a una pantalla móvil sin desbordar", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page.getByRole("link", { name: "Crear promoción", exact: false }).last()).toBeVisible()
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
  expect(fits).toBe(true)
})
