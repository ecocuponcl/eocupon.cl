/**
 * Evidencia 03 — instagram_manage_insights
 *
 * Meta Developers muestra las llamadas de prueba del permiso como completadas,
 * pero el token anterior lo rechazaba con (10) no permission.
 *
 * Este spec diagnóstica si el permiso está ahora disponible con el token actual:
 *   1. Inspecciona el token con /debug_token para listar permisos activos.
 *   2. Si instagram_manage_insights está en el token, consulta reach real de la
 *      publicación existente y lo muestra en el dashboard.
 *   3. Si el permiso aún no está en el token, reporta el diagnóstico exacto.
 *      No simula resultados bajo ninguna circunstancia.
 *
 * El video muestra el recorrido del dashboard de métricas independientemente
 * del estado del permiso.
 *
 * Requisitos:
 *   PLAYWRIGHT_BASE_URL=https://ecocupon-6ksr7wc5g-ecocupon.vercel.app
 *   E2E_USER_EMAIL, E2E_USER_PASSWORD
 *   META_ACCESS_TOKEN_REVIEW  → token generado en Graph API Explorer con
 *                                instagram_manage_insights solicitado
 *   META_APP_ID               → 1871715234012329
 *
 * SEGURIDAD: El token de acceso nunca se escribe en el DOM del browser ni en
 * el log de Playwright. Las llamadas a la Graph API las hace el test via
 * page.request (no pasan por el browser que graba el video).
 */
import { test, expect } from "@playwright/test"
import { ENV, login, goToIntegraciones, getConnectStatus } from "./helpers"

// Publicación conocida de @ecocupon.cl (ID verificado, 26 dic 2026)
const MEDIA_ID = "18081782525770331"
const APP_ID = process.env.META_APP_ID ?? "1871715234012329"

test.describe("03 — instagram_manage_insights: diagnóstico y métricas reales", () => {
  test.skip(!ENV.EMAIL || !ENV.PASS, "Falta E2E_USER_EMAIL / E2E_USER_PASSWORD")
  test.skip(!ENV.BASE.startsWith("https://"), "PLAYWRIGHT_BASE_URL debe ser HTTPS")

  test("03-instagram-insights", async ({ page, request }) => {
    // ── 1. Login ──────────────────────────────────────────────────────────────
    await login(page)

    // ── 2. Estado del token de acceso (diagnóstico directo de Meta) ───────────
    let insightsDisponibles = false
    let reachReal: number | null = null

    if (!ENV.META_TOKEN) {
      console.warn(
        "⚠️  META_ACCESS_TOKEN_REVIEW no configurado.\n" +
        "Pasos para obtenerlo:\n" +
        "1. Ir a https://developers.facebook.com/tools/explorer/\n" +
        "2. Seleccionar app Ecocupon (ID " + APP_ID + ")\n" +
        "3. Añadir permiso instagram_manage_insights\n" +
        "4. Generar token → exportar como META_ACCESS_TOKEN_REVIEW\n" +
        "Meta Developers indica las llamadas de prueba como completadas.\n" +
        "Si el permiso no aparece en la lista de scopes disponibles, confirmar\n" +
        "con Meta si requiere acceso avanzado adicional post-Review."
      )
    } else {
      // Inspeccionar token: listar permisos activos y verificar validez.
      // La llamada va directo a Meta desde el proceso de Node.js del test —
      // el token NO aparece en el browser ni en el video.
      const debugResp = await request.get(
        `https://graph.facebook.com/debug_token?input_token=${ENV.META_TOKEN}&access_token=${ENV.META_TOKEN}`
      )
      const debugJson = await debugResp.json().catch(() => null)

      if (!debugJson?.data?.is_valid) {
        const err = debugJson?.data?.error ?? debugJson?.error
        console.error(
          "❌ Token inválido o expirado.\n" +
          "Código de error: " + (err?.code ?? "N/A") + "\n" +
          "Mensaje: " + (err?.message ?? JSON.stringify(debugJson))
        )
        // No falla — el video sigue mostrando el dashboard.
      } else {
        const permisos: string[] = debugJson.data.scopes ?? []
        const tokenType: string = debugJson.data.type ?? "UNKNOWN"
        const expiresAt: number = debugJson.data.expires_at ?? 0

        console.log("Token type:", tokenType)
        console.log("Permisos activos:", permisos.join(", ") || "(ninguno)")
        if (expiresAt) {
          const expiresDate = new Date(expiresAt * 1000).toISOString()
          console.log("Expira:", expiresDate)
        } else {
          console.log("Expira: sin fecha (System User Token)")
        }

        insightsDisponibles = permisos.includes("instagram_manage_insights")

        if (!insightsDisponibles) {
          console.error(
            "⛔ BLOQUEO: instagram_manage_insights no está en este token.\n" +
            "Permisos presentes: " + permisos.join(", ") + "\n" +
            "Meta Developers muestra las llamadas de prueba como completadas.\n" +
            "Posibles causas:\n" +
            "  a) El permiso requiere acceso avanzado aprobado por Meta.\n" +
            "  b) La Login Configuration 1512894850771431 no incluye el permiso.\n" +
            "  c) El token fue generado antes de solicitar el permiso en la config.\n" +
            "Acción: regenerar el token desde Graph API Explorer con el permiso \n" +
            "        instagram_manage_insights explícitamente marcado."
          )
        } else {
          // ── 3. Consultar reach real ─────────────────────────────────────────
          const insightsResp = await request.get(
            `https://graph.facebook.com/v27.0/${MEDIA_ID}/insights?metric=reach&access_token=${ENV.META_TOKEN}`
          )
          const insightsJson = await insightsResp.json().catch(() => null)

          if (insightsJson?.error) {
            console.error(
              "❌ Error de API al consultar insights:\n" +
              "  code: " + insightsJson.error.code + "\n" +
              "  message: " + insightsJson.error.message + "\n" +
              "  type: " + insightsJson.error.type
            )
          } else {
            reachReal = insightsJson?.data?.[0]?.values?.[0]?.value ?? null
            if (typeof reachReal === "number") {
              console.log("✅ Reach real de la publicación:", reachReal)
            } else {
              console.warn("⚠️  Reach no disponible en la respuesta:", JSON.stringify(insightsJson))
            }
          }
        }
      }
    }

    // ── 4. Dashboard de métricas (video independiente del estado del token) ────
    await goToIntegraciones(page)
    await page.screenshot({ path: ".hallmark/shots/03a-integraciones-metricas.png" })

    // Verificar reach guardado en BD (puede ser de un sync previo)
    const statusJson = await getConnectStatus(page)
    const publishedPosts = (statusJson.posts as Array<{ status: string; reach?: number | null }>)
      ?.filter((p) => p.status === "published") ?? []

    const postConReach = publishedPosts.find(
      (p) => typeof p.reach === "number" && p.reach !== null
    )
    if (postConReach) {
      console.log("✅ Reach guardado en BD:", postConReach.reach)
      await page.screenshot({ path: ".hallmark/shots/03b-reach-en-dashboard.png" })
    } else {
      console.log(
        publishedPosts.length > 0
          ? "ℹ️  Posts publicados pero sin reach (instagram_manage_insights pendiente de aprobación)"
          : "ℹ️  Sin posts publicados en esta cuenta de prueba"
      )
    }

    // Ir a la sección de métricas/estadísticas si existe
    await page.goto(ENV.BASE + "/dashboard")
    await page.waitForLoadState("networkidle")
    await page.screenshot({ path: ".hallmark/shots/03c-dashboard-metricas.png" })

    // ── 5. Resultado final ────────────────────────────────────────────────────
    if (insightsDisponibles && typeof reachReal === "number") {
      console.log("✅ instagram_manage_insights: DISPONIBLE. Reach real:", reachReal)
    } else if (insightsDisponibles) {
      console.log("⚠️  instagram_manage_insights: permiso activo pero reach no retornado")
    } else {
      console.log("⚠️  instagram_manage_insights: pendiente de aprobación o token sin permiso")
    }

    // El test no falla por falta del permiso — el video evidencia el recorrido real.
    // La falta del permiso queda documentada en los logs del CI.
    console.log("✅ 03-instagram-insights: recorrido completado")
  })
})
