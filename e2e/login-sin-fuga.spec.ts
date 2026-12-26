import { expect, test } from "@playwright/test"
import { CORREO_INEXISTENTE } from "./helpers"

// Seguridad del formulario de login: aunque fallara la hidratación, la
// contraseña no puede viajar por GET ni quedar expuesta en la URL. El envío
// nativo ahora es POST (405 controlado) y el envío hidratado llama a Supabase.
test("un login fallido nunca expone credenciales en la URL", async ({ page }) => {
  const peticionToken = page
    .waitForResponse(
      (r) => r.url().includes("/auth/v1/token") && r.request().method() === "POST",
    )
    .catch(() => null)

  await page.goto("/auth/login")
  await page.getByPlaceholder("tu@email.com").fill(CORREO_INEXISTENTE)
  await page.getByPlaceholder("********").fill("ClaveInvalida123!")
  await page.getByRole("button", { name: "Iniciar sesión" }).click()

  const respuesta = await peticionToken
  expect(respuesta?.status()).toBe(400)

  // Ni query string ni la contraseña en la barra de direcciones.
  await expect(page).toHaveURL(/\/auth\/login$/)
  expect(page.url()).not.toContain("?")
  expect(page.url()).not.toContain("ClaveInvalida")

  await expect(page.getByText("Correo o contraseña incorrectos.")).toBeVisible()
})
