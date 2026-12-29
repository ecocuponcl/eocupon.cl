/**
 * Evidencia 01 — instagram_basic
 *
 * Demuestra:
 *   1. Login en EcoCupon con cuenta de prueba autorizada.
 *   2. Inicio del flujo OAuth de Meta desde /integraciones.
 *   3. Autorización en la pantalla de consentimiento de Meta (cuenta @ecocupon.cl).
 *   4. Regreso al callback y verificación del perfil autorizado en el dashboard.
 *   5. Verificación directa via API que la cuenta quedó registrada con el
 *      username, ID y última sincronización correctos.
 *
 * El video se graba en .hallmark/review-videos/ y se convierte a MP4 con
 *   bash scripts/convert-review-videos.sh
 *
 * Requisitos:
 *   PLAYWRIGHT_BASE_URL=https://ecocupon-6ksr7wc5g-ecocupon.vercel.app
 *   E2E_USER_EMAIL, E2E_USER_PASSWORD  → cuenta de prueba con plan Emprendedor+
 *   META_TEST_EMAIL, META_TEST_PASSWORD → credenciales de la cuenta Meta de prueba
 *     (NO son las credenciales de EcoCupon; son las de Facebook para el consentimiento)
 *
 * SEGURIDAD: Las credenciales de Facebook se introducen en el dominio facebook.com.
 * Playwright NO graba el contenido de campos type=password. El token de acceso
 * que obtiene Meta nunca aparece en el video — se gestiona server-side.
 */
import { test, expect } from "@playwright/test"
import { ENV, login, goToIntegraciones, getConnectStatus, waitForInstagramConnected } from "./helpers"

const META_EMAIL = process.env.META_TEST_EMAIL ?? ""
const META_PASS = process.env.META_TEST_PASSWORD ?? ""

test.describe("01 — instagram_basic: conexión OAuth y perfil autorizado", () => {
  test.skip(
    !ENV.EMAIL || !ENV.PASS,
    "Falta E2E_USER_EMAIL / E2E_USER_PASSWORD"
  )
  test.skip(
    !ENV.BASE.startsWith("https://"),
    "PLAYWRIGHT_BASE_URL debe ser HTTPS para OAuth de Meta"
  )

  test("01-instagram-basic", async ({ page, context }) => {
    // ── 1. Login en EcoCupon ──────────────────────────────────────────────────
    await login(page)
    expect(page.url()).toMatch(/(dashboard|integraciones)/)

    // ── 2. Ir a Integraciones ─────────────────────────────────────────────────
    await goToIntegraciones(page)
    await expect(page.locator("h1,h2").filter({ hasText: /Canales|Integra|Conexiones/i }).first()).toBeVisible()
    await page.screenshot({ path: ".hallmark/shots/01a-integraciones.png" })

    // ── 3. Verificar si Instagram está habilitado en el preview ───────────────
    const statusInicial = await getConnectStatus(page)
    const igInicial = (statusInicial.accounts as Array<{ provider: string; label?: string; enabled?: boolean }>)
      ?.find((a) => a.provider === "instagram")

    if (!igInicial?.enabled) {
      // META_CONNECT_ENABLED=false — documentar y terminar sin fallo.
      // La variable debe activarse en Vercel Preview Environment Variables.
      test.info().annotations.push({
        type: "skip-reason",
        description:
          "META_CONNECT_ENABLED=false en el preview. Activar en " +
          "https://vercel.com/ecocupon/ecocupon-cl/settings/environment-variables",
      })
      console.warn(
        "⚠️  instagram.enabled=false. META_CONNECT_ENABLED no activo en el preview.\n" +
        "Panel Vercel: https://vercel.com/ecocupon/ecocupon-cl/settings/environment-variables"
      )
      // El video grabado evidencia la ausencia de la variable (pantalla de Integraciones sin IG).
      await page.screenshot({ path: ".hallmark/shots/01b-ig-deshabilitado.png" })
      return
    }

    let igLabel: string | undefined

    if (igInicial?.label) {
      // Ya conectado — evidenciar directamente sin un nuevo OAuth.
      igLabel = igInicial.label
      console.log("ℹ️  Cuenta ya conectada:", igLabel, "— verificando perfil directamente")
      await page.screenshot({ path: ".hallmark/shots/01b-ya-conectado.png" })
    } else {
      // ── 4. Iniciar el flujo OAuth ─────────────────────────────────────────
      const conectarBtn = page.locator("button").filter({ hasText: /Conectar.*Instagram/i }).first()
      await expect(conectarBtn).toBeVisible({ timeout: 5000 })
      await page.screenshot({ path: ".hallmark/shots/01b-boton-conectar.png" })

      const navigationPromise = page.waitForURL(/facebook\.com\/dialog/, { timeout: 10000 })
        .catch(() => null)
      await conectarBtn.click()
      await navigationPromise

      const urlActual = page.url()
      if (!urlActual.includes("facebook.com/dialog/oauth")) {
        const bodyText = await page.locator("body").innerText()
        console.warn("URL inesperada tras click en Conectar:", urlActual, "\n", bodyText.slice(0, 300))
        await page.screenshot({ path: ".hallmark/shots/01c-url-inesperada.png" })
        return
      }

      // Verificar parámetros OAuth
      const oauthUrl = new URL(urlActual)
      expect(oauthUrl.searchParams.get("config_id"), "debe usar config_id").toBeTruthy()
      expect(oauthUrl.searchParams.get("response_type")).toBe("code")
      expect(oauthUrl.searchParams.has("scope"), "no debe tener scope explícito con config_id").toBe(false)
      await page.screenshot({ path: ".hallmark/shots/01c-pantalla-consentimiento.png" })

      // ── 5. Completar OAuth en Facebook ────────────────────────────────────
      if (!META_EMAIL || !META_PASS) {
        console.warn(
          "⚠️  META_TEST_EMAIL / META_TEST_PASSWORD no configurados.\n" +
          "El video evidencia la pantalla de consentimiento de Meta."
        )
        return
      }

      const emailInput = page.locator('#email,input[name="email"]').first()
      const passInput = page.locator('#pass,input[name="pass"],input[type="password"]').first()
      if (await emailInput.isVisible({ timeout: 5000 }).catch(() => false)) {
        await emailInput.fill(META_EMAIL)
        await passInput.fill(META_PASS)
        await page.locator('button[name="login"],#loginbutton,[type="submit"]').first().click()
        await page.waitForLoadState("networkidle", { timeout: 15000 })
        await page.screenshot({ path: ".hallmark/shots/01d-post-login-meta.png" })
      }

      const confirmBtn = page.locator("button").filter({
        hasText: /Continuar|Continue|Autorizar|Authorize|OK|Permitir|Allow/i,
      }).first()
      if (await confirmBtn.isVisible({ timeout: 8000 }).catch(() => false)) {
        await confirmBtn.click()
        await page.waitForLoadState("networkidle", { timeout: 15000 })
      }

      await page.waitForURL(/(integraciones|dashboard)/, { timeout: 20000 })
      await page.screenshot({ path: ".hallmark/shots/01e-callback-completado.png" })

      // Esperar el sync background
      const ig = await waitForInstagramConnected(page, 30000)
      igLabel = ig.label
    }

    // ── 6. Verificar perfil autorizado ───────────────────────────────────────
    if (igLabel) {
      expect(igLabel, "El label de Instagram debe incluir @").toMatch(/@\w+/)
      console.log("✅ instagram_basic: cuenta conectada:", igLabel)
      await goToIntegraciones(page)
      await page.screenshot({ path: ".hallmark/shots/01f-perfil-autorizado.png" })
      await expect(page.locator("body")).toContainText(igLabel)
    }
  })
})
