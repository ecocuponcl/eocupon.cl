import { expect, test } from "@playwright/test"
import { UUID_INEXISTENTE } from "./helpers"

// PENDIENTE DE AUTORIZACIÓN: compartir incrementa shares_count en producción y
// "Copiar link" escribe en el portapapeles. Hace falta un cupón de prueba.
test.skip(process.env.E2E_ISOLATED !== "1", "Requiere un entorno E2E aislado con datos de prueba.")

test("el cupón público ofrece compartir por WhatsApp y copiar el enlace", async ({ page }) => {
  test.skip(!process.env.E2E_COUPON_ID, "Falta E2E_COUPON_ID de un cupón de prueba.")

  await page.goto(`/cupon/${process.env.E2E_COUPON_ID}`)
  await expect(page.getByRole("button", { name: "WhatsApp" })).toBeVisible()
  await expect(page.getByRole("button", { name: /copiar link/i })).toBeVisible()
})

// Verificable sin autorización ni datos: una ruta de cupón inexistente no
// expone botones de compartir.
test("un cupón inexistente no expone acciones de compartir", async ({ page }) => {
  const respuesta = await page.goto(`/cupon/${UUID_INEXISTENTE}`)

  expect(respuesta?.status()).toBe(404)
  await expect(page.getByRole("button", { name: "WhatsApp" })).toHaveCount(0)
})
