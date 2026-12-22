import { expect, test, type Page } from "@playwright/test"
import {
  MOTIVO_SIN_ENTORNO,
  PAGO,
  assertNoProduccion,
  asegurarRut,
  asegurarUsuario,
  entornoListo,
  flowCall,
  inscribirTarjeta,
  login,
  pagarOrden,
  perfil,
  destinoSandbox,
  supabaseGet,
  suscribirse,
} from "./pago-helpers"

/**
 * E2E de suscripciones y cobros con Flow Sandbox.
 *
 * Requiere un entorno de staging (ver docs/runbooks/staging-e2e.md). Sin él la
 * suite se omite: nunca escribe en el proyecto Supabase de producción.
 * El aviso de Flow se inyecta llamando al mismo endpoint que Flow usa, porque el
 * callback real necesita una URL pública que en CI no está disponible.
 */

test.describe.configure({ mode: "serial" })

interface Perfil {
  id: string
  email: string
  plan_type: string
  billing_period: string | null
  plan_ends_at: string | null
  flow_customer_id: string | null
  flow_subscription_id: string | null
}

async function perfilActual(): Promise<Perfil> {
  return perfil()
}

async function totalSuscripciones(customerId: string): Promise<number> {
  const r = await flowCall<{ total: number }>("customer/getSubscriptions", { customerId })
  return r.total
}

async function pagosDeOrden(flowOrder: number): Promise<number> {
  const filas = await supabaseGet<unknown[]>(`flow_payments?flow_order=eq.${flowOrder}&select=flow_order`)
  return filas.length
}

async function crearOrden(commerceOrder: string, amount: number) {
  return flowCall<{ token: string; url: string; flowOrder: number }>(
    "payment/create",
    {
      commerceOrder,
      subject: "E2E Ecocupon",
      currency: "CLP",
      amount,
      email: PAGO.email,
      paymentMethod: 9,
      urlConfirmation: "http://127.0.0.1:9/e2e",
      urlReturn: PAGO.baseURL,
    },
    "POST",
  )
}

async function avisar(page: Page, token: string) {
  const res = await page.request.post(`${PAGO.baseURL}/api/flow/callback`, { form: { token } })
  return { status: res.status(), json: (await res.json().catch(() => ({}))) as Record<string, unknown> }
}

test.beforeEach(() => {
  test.skip(!entornoListo(), MOTIVO_SIN_ENTORNO)
  test.setTimeout(180_000)
})

test.beforeAll(async () => {
  if (!entornoListo()) return
  assertNoProduccion()
  await asegurarUsuario()
})

test("la suscripción activa el plan y fija plan_ends_at", async ({ page }) => {
  await login(page)
  await asegurarRut(page)
  await suscribirse(page)
  await inscribirTarjeta(page)

  await page.waitForURL(/\/dashboard\/cuenta\?estado=(activo|pendiente)/, { timeout: 120_000 })
  expect(page.url()).toContain("estado=activo")
  await expect(page.getByText(/Instagram, hasta el/)).toBeVisible()

  const p = await perfilActual()
  expect(p.plan_type).toBe("pro")
  expect(p.billing_period).toBe("anual")
  expect(p.flow_subscription_id).toBeTruthy()
  expect(new Date(p.plan_ends_at ?? 0).getTime()).toBeGreaterThan(Date.now())
})

test("repetir la solicitud no crea una segunda suscripción", async ({ page }) => {
  const antes = await perfilActual()

  await login(page)
  await suscribirse(page)
  await inscribirTarjeta(page)
  await page.waitForURL(/\/dashboard\/cuenta\?estado=activo/, { timeout: 120_000 })

  const despues = await perfilActual()
  expect(despues.flow_subscription_id).toBe(antes.flow_subscription_id)
  expect(await totalSuscripciones(despues.flow_customer_id!)).toBe(1)
})

test("la activación corresponde a una factura aplicada del contrato", async () => {
  const p = await perfilActual()
  const pagos = await supabaseGet<{ covered_until: string }[]>(
    `flow_payments?user_id=eq.${p.id}&subscription_id=eq.${p.flow_subscription_id}&applied_at=not.is.null&invoice_id=not.is.null&select=covered_until`,
  )
  expect(pagos).toHaveLength(1)
  expect(Date.parse(pagos[0].covered_until)).toBe(Date.parse(p.plan_ends_at!))
})

test("una orden independiente del mismo importe y su repetición no conceden acceso", async ({ page }) => {
  const p = await perfilActual()
  const orden = await crearOrden(`${p.flow_subscription_id}_e2e_${Date.now()}`, PAGO.monto)
  await pagarOrden(page, destinoSandbox(orden.url, orden.token))
  for (let i = 0; i < 2; i++) {
    const aviso = await avisar(page, orden.token)
    expect(aviso.status).toBe(503)
    expect(await pagosDeOrden(orden.flowOrder)).toBe(0)
    expect((await perfilActual()).plan_ends_at).toBe(p.plan_ends_at)
  }
  const cola = await supabaseGet<{reason: string}[]>(
    `flow_reconciliation?flow_order=eq.${orden.flowOrder}&select=reason`,
  )
  expect(cola).toEqual([{ reason: "invoice" }])
})

test("un pago rechazado no registra cobro ni extiende el periodo", async ({ page }) => {
  const p = await perfilActual()
  const antes = p.plan_ends_at
  const orden = await crearOrden(`${p.flow_subscription_id}_e2e_rechazo_${Date.now()}`, PAGO.monto)

  await pagarOrden(page, destinoSandbox(orden.url, orden.token), true)
  const aviso = await avisar(page, orden.token)

  expect(aviso.status).toBe(200)
  expect(aviso.json.status).toBe(3)
  expect(await pagosDeOrden(orden.flowOrder)).toBe(0)
  expect((await perfilActual()).plan_ends_at).toBe(antes)
})

test("un importe distinto queda pendiente de conciliación", async ({ page }) => {
  const p = await perfilActual()
  const antes = p.plan_ends_at
  const orden = await crearOrden(`${p.flow_subscription_id}_e2e_monto_${Date.now()}`, 500)

  await pagarOrden(page, destinoSandbox(orden.url, orden.token))
  const aviso = await avisar(page, orden.token)

  expect(aviso.status).toBe(503)
  expect(await supabaseGet(`flow_reconciliation?flow_order=eq.${orden.flowOrder}&select=reason`))
    .toEqual([{ reason: "contract" }])
  expect(await pagosDeOrden(orden.flowOrder)).toBe(0)
  expect((await perfilActual()).plan_ends_at).toBe(antes)
})

test("un token que Flow no conoce devuelve error", async ({ page }) => {
  const aviso = await avisar(page, "token-que-no-existe")
  expect(aviso.status).toBe(503)
})

test("un aviso sin token responde 400", async ({ page }) => {
  const res = await page.request.post(`${PAGO.baseURL}/api/flow/callback`, { form: {} })
  expect(res.status()).toBe(400)
})

test("cancelar conserva el acceso durante el periodo pagado", async ({ page }) => {
  const antes = await perfilActual()
  await flowCall("subscription/cancel", { subscriptionId: antes.flow_subscription_id! }, "POST")
  await login(page)
  await suscribirse(page)
  await inscribirTarjeta(page)
  await page.waitForURL(/\/dashboard\/cuenta\?estado=activo/, { timeout: 120_000 })
  const despues = await perfilActual()
  expect(despues.flow_subscription_id).toBe(antes.flow_subscription_id)
  expect(despues.plan_ends_at).toBe(antes.plan_ends_at)
  expect(despues.plan_type).toBe("pro")
  expect(await totalSuscripciones(despues.flow_customer_id!)).toBe(1)
})
