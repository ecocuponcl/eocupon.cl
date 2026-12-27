import { chromium } from "@playwright/test"
import assert from "node:assert/strict"

// Acepta un servidor externo via PLAYWRIGHT_BASE_URL (usado en CI y en smoke
// contra previews de Vercel). Sin la variable levanta en el puerto local del
// servidor de desarrollo.
const origin = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:38419").replace(/\/$/, "")
const isExternal = !origin.includes("127.0.0.1") && !origin.includes("localhost")

const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  // En servidores locales bloqueamos recursos externos para aislar el test.
  // Contra previews remotas no bloqueamos (los assets están en el mismo host).
  if (!isExternal) {
    await page.route("**/*", route =>
      route.request().url().startsWith(origin + "/") ? route.continue() : route.abort()
    )
  }
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    for (const path of ["/", "/stickers", "/creative", "/integraciones", "/reciclaje", "/recicla", "/planes"]) {
      const res = await page.goto(origin + path, { waitUntil: "domcontentloaded" })
      assert.equal(res.status(), 200, path)
      if (path === "/") {
        // El h1 de la portada comercial: "Vende hoy. Haz que te vuelvan a comprar."
        assert.match(await page.locator("h1").innerText(), /catálogo|oportunidades|vende hoy/i)
        // El sticker QR apunta a /cuponera
        assert.ok(
          (await page.locator('a[href="/cuponera"]').count()) >= 1,
          "Falta enlace a /cuponera"
        )
      }
      if (path.startsWith("/recicla")) assert.equal(await page.locator("#piloto").count(), 1)
      if (path === "/planes") assert.equal(new URL(page.url()).pathname, "/precios")
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      assert(overflow <= 1, path + " overflow " + overflow)
      console.log(width, path, res.status())
    }
  }
} finally {
  await browser.close()
}
