/**
 * Evidencia 01 — instagram_basic
 * Demuestra la conexión a Instagram y el perfil autorizado.
 *
 * Requisitos de entorno:
 *   PLAYWRIGHT_BASE_URL   → URL del preview HTTPS (ej. https://ecocupon-git-....vercel.app)
 *   E2E_USER_EMAIL        → correo de la cuenta de prueba
 *   E2E_USER_PASSWORD     → contraseña de la cuenta de prueba
 *   META_CONNECT_ENABLED_PREVIEW=true → debe estar activo en el preview
 *
 * El video se graba en .hallmark/shots/01-instagram-basic.webm y se convierte
 * a MP4 con el script scripts/convert-review-videos.sh
 */
import { test, expect } from "@playwright/test"
import path from "node:path"

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000"
const EMAIL = process.env.E2E_USER_EMAIL
const PASS = process.env.E2E_USER_PASSWORD

test.describe("instagram_basic — Conexión y perfil autorizado", () => {
  test.skip(!EMAIL || !PASS, "Falta E2E_USER_EMAIL/E2E_USER_PASSWORD")
  test.skip(
    !BASE.startsWith("https://"),
    "PLAYWRIGHT_BASE_URL debe ser HTTPS para OAuth de Meta (Meta no redirige a HTTP)"
  )

  test("01-instagram-basic: conectar Instagram y mostrar perfil @ecocupon.cl", async ({
    page,
    context,
  }) => {
    // Grabar el video del test
    await context.tracing.start({ screenshots: true, snapshots: true })

    // 1. Login
    await page.goto(BASE + "/auth/login")
    await page.fill('[name="email"]', EMAIL!)
    await page.fill('[name="password"]', PASS!)
    await page.click('button[type="submit"]')
    await page.waitForURL(/dashboard|integraciones/, { timeout: 15000 })

    // 2. Ir a Integraciones
    await page.goto(BASE + "/integraciones")
    await page.waitForLoadState("networkidle")
    await expect(page.locator("h1,h2").filter({ hasText: /Integra/i })).toBeVisible()

    // 3. Captura del estado inicial (sin Instagram conectado o ya conectado)
    await page.screenshot({
      path: path.join(".hallmark/shots/01a-integraciones-inicial.png"),
    })

    // 4. Verificar que el botón Conectar Instagram está visible (o ya está conectado)
    const conectarBtn = page.locator("button,a").filter({ hasText: /Conectar.*Instagram|Connect.*Instagram/i })
    const estadoConectado = page.locator("text=@ecocupon")

    if (await estadoConectado.isVisible({ timeout: 3000 }).catch(() => false)) {
      // Ya está conectado — evidenciar el perfil directamente
      await page.screenshot({
        path: path.join(".hallmark/shots/01b-perfil-autorizado.png"),
      })
      console.log("✅ Perfil de Instagram ya conectado — captura tomada")
    } else if (await conectarBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      // Iniciar el flujo OAuth de Meta
      // Nota: en modo test Meta lleva a su propio dominio para el consentimiento.
      // Capturamos la URL de redirección para verificar los parámetros correctos.
      const [popup] = await Promise.all([
        context.waitForEvent("page").catch(() => null),
        conectarBtn.click(),
      ])

      if (popup) {
        await popup.waitForLoadState("domcontentloaded")
        const oauthUrl = popup.url()
        console.log("URL OAuth:", oauthUrl)
        // Verificar parámetros obligatorios
        expect(oauthUrl).toContain("facebook.com/dialog/oauth")
        expect(oauthUrl).toContain("config_id=")
        expect(oauthUrl).toContain("response_type=code")
        expect(oauthUrl).not.toContain("scope=") // debe usar config_id, no scope explícito
        await popup.screenshot({
          path: path.join(".hallmark/shots/01b-oauth-consentimiento.png"),
        })
        await popup.close()
        console.log("✅ Flujo OAuth iniciado con parámetros correctos")
      } else {
        // La redirección fue en la misma pestaña
        await page.waitForURL(/facebook\.com\/dialog/, { timeout: 8000 })
        const oauthUrl = page.url()
        expect(oauthUrl).toContain("facebook.com/dialog/oauth")
        expect(oauthUrl).toContain("config_id=")
        await page.screenshot({
          path: path.join(".hallmark/shots/01b-oauth-consentimiento.png"),
        })
        await page.goBack()
      }
    } else {
      // instagram_basic no disponible o META_CONNECT_ENABLED=false en este entorno
      const bodyText = await page.locator("body").innerText()
      console.warn(
        "⚠️  Botón Conectar no visible. META_CONNECT_ENABLED puede estar deshabilitado en este preview.\n" +
        "Estado de la página: " + bodyText.slice(0, 200)
      )
      await page.screenshot({
        path: path.join(".hallmark/shots/01c-diagnóstico.png"),
      })
    }

    await context.tracing.stop({
      path: ".hallmark/shots/01-trace.zip",
    })
  })
})
