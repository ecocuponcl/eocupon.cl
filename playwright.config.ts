import { defineConfig, devices } from "@playwright/test"
import path from "node:path"

// Suite funcional de Ecocupon. El proyecto Supabase que usa .env.local es
// PRODUCCIÓN: los tests que crearían usuarios, cupones o incrementarían
// contadores están marcados como pendientes en e2e/ y solo se ejecutan con
// credenciales de una cuenta de prueba autorizada (ver e2e/README.md).

// Por defecto la suite levanta su propio servidor en el puerto 3000. Con
// PLAYWRIGHT_BASE_URL se apunta a una instancia ya en marcha (Next no permite un
// segundo `next dev` sobre el mismo directorio, así que si ya tienes uno
// levantado hay que usar esta vía).
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000"
const apuntaAServidorExterno = Boolean(process.env.PLAYWRIGHT_BASE_URL)

// Directorio de salida de videos de evidencia para Meta App Review.
// Los archivos se generan en WEBM y se convierten a MP4 con
// scripts/convert-review-videos.sh
const REVIEW_VIDEO_DIR = path.join(process.cwd(), ".hallmark", "review-videos")

export default defineConfig({
  testDir: "./e2e",
  // Corta la corrida si la configuración apunta a producción: los e2e escriben.
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Video desactivado por defecto para la suite principal (evita overhead).
    // Los specs de meta-review lo activan con la opción de proyecto "meta-review".
    video: "off",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: ["**/meta-review/**"],
    },
    {
      // Proyecto dedicado para los recorridos de evidencia de Meta App Review.
      // Activa grabación de video en todos los tests del directorio meta-review.
      // Uso: npx playwright test --project=meta-review
      name: "meta-review",
      testMatch: ["**/meta-review/**/*.spec.ts"],
      outputDir: REVIEW_VIDEO_DIR,
      use: {
        ...devices["Desktop Chrome"],
        // Grabar siempre — necesitamos evidencia independientemente del resultado.
        video: {
          mode: "on",
          size: { width: 1280, height: 800 },
        },
        // Las credenciales nunca deben aparecer en el video: se ocultan en los
        // helpers de login antes de que Playwright empiece a grabar acciones.
        // Ver e2e/meta-review/helpers.ts → maskCredentials().
      },
      // Sin globalSetup que apunte a producción — el preview es un entorno propio.
      // La variable PLAYWRIGHT_BASE_URL dirige al preview.
    },
  ],
  webServer: apuntaAServidorExterno
    ? undefined
    : {
        command: "pnpm dev",
        url: baseURL,
        reuseExistingServer: true,
        // El primer arranque de Turbopack compila las rutas bajo demanda y puede
        // tardar bastante en una máquina fría.
        timeout: 180_000,
        stdout: "pipe",
        stderr: "pipe",
      },
})
