import { expect, test } from "@playwright/test"

// Verifica el lado de la app del handshake OAuth sin depender de Google:
// intercepta la llamada a Supabase Auth y corta la navegación antes de salir.
test("el botón de Google pide autorización con el proveedor y el callback correctos", async ({
  page,
}) => {
  let urlAuthorize: string | null = null
  await page.route("**/auth/v1/authorize**", async (route) => {
    urlAuthorize = route.request().url()
    await route.abort()
  })

  await page.goto("/auth/login")
  await page.getByRole("button", { name: "Continuar con Google" }).click()

  await expect
    .poll(() => urlAuthorize, { message: "debe llamarse a Supabase Auth /authorize" })
    .not.toBeNull()

  expect(urlAuthorize).toContain("provider=google")
  expect(decodeURIComponent(urlAuthorize!)).toContain("/auth/callback")
})

// El flujo completo exige una cuenta de Google real; se ejecuta solo si el
// usuario autoriza una cuenta de prueba.
// NOTA (verificado a mano el 2026-11-09): hoy la app envía a Google y Google
// responde redirect_uri_mismatch, porque el callback de Supabase no está
// registrado en el cliente OAuth de Google Cloud. Este test fallará hasta que
// se corrija esa configuración externa.
test("el login con Google completa el consentimiento y vuelve a /dashboard", async ({ page }) => {
  test.skip(
    !process.env.E2E_GOOGLE_EMAIL,
    "Falta E2E_GOOGLE_EMAIL: hace falta una cuenta de Google de prueba autorizada.",
  )
  test.fixme(
    true,
    "Bloqueado por redirect_uri_mismatch: registrar https://vwjdfyljacoxwabtfoco.supabase.co/auth/v1/callback en Google Cloud Console.",
  )

  await page.goto("/auth/login")
  await page.getByRole("button", { name: "Continuar con Google" }).click()
  await page.getByRole("textbox", { name: /correo|email/i }).fill(process.env.E2E_GOOGLE_EMAIL!)
  await page.getByRole("button", { name: /siguiente|next/i }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
})

test("login por correo solicita OTP sin crear usuario y conserva destino OAuth", async ({page})=>{
  const id="12345678-1234-1234-1234-123456789abc"
  const next="/oauth/consent?authorization_id="+id
  let requestBody: Record<string,unknown> | null = null
  let requestUrl = ""
  await page.route("**/auth/v1/otp**",async route=>{
    requestBody=route.request().postDataJSON()
    requestUrl=route.request().url()
    await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({})})
  })
  await page.goto("/auth/login?next="+encodeURIComponent(next))
  await page.getByPlaceholder("tu@email.com").fill("qa@test.local")
  await page.getByRole("button",{name:"Entrar con enlace o código por correo"}).click()
  await expect(page.getByText("Si tu cuenta existe",{exact:false})).toBeVisible()
  expect(requestBody).toMatchObject({email:"qa@test.local",create_user:false})
  // Supabase JS appends emailRedirectTo as redirect_to=encodeURIComponent(url) in the
  // request URL. One decodeURIComponent unwraps Supabase's layer; the ?next= value
  // stays percent-encoded because trialAuthLink encodes it before passing to Supabase.
  const decoded = decodeURIComponent(requestUrl)
  expect(decoded).toContain("/auth/callback?next=")
  // The next param carries the OAuth consent path URL-encoded: %2Foauth%2Fconsent
  expect(decoded).toContain("%2Foauth%2Fconsent")
  expect(decoded).toContain("authorization_id")
})
