import "server-only"
import { createHmac } from "node:crypto"
import { SITE_URL } from "@/lib/site-url"

/**
 * Cliente mínimo del API de Flow.
 *
 * Cada llamada va firmada: los parámetros se ordenan por nombre y se concatenan
 * como `clavevalor` **sin separadores** (así lo define Flow, no es un descuido),
 * y ese texto se firma con HMAC-SHA256 usando la secret key. La firma viaja como
 * `s` y la secret key nunca sale del servidor.
 */

const FLOW_API =
  process.env.FLOW_ENV === "sandbox"
    ? "https://sandbox.flow.cl/api"
    : "https://www.flow.cl/api"

export class FlowError extends Error {
  code: number

  constructor(message: string, code: number) {
    super(message)
    this.name = "FlowError"
    this.code = code
  }
}

/** Flow rechaza cobros si el comercio asociado con la cuenta está desactivado. */
export function isFlowCommerceInactive(error: unknown): boolean {
  return error instanceof FlowError && error.code === 501 &&
    /\bcommerce\s+(?:is\s+)?deactivated\b/i.test(error.message)
}

function sign(params: Record<string, string>, secret: string): string {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}${params[key]}`)
    .join("")
  return createHmac("sha256", secret).update(payload).digest("hex")
}

export async function flowCall<T>(
  service: string,
  params: Record<string, string | number>,
  method: "GET" | "POST" = "GET",
): Promise<T> {
  const apiKey = process.env.FLOW_API_KEY
  const secret = process.env.FLOW_SECRET_KEY

  if (!apiKey || !secret) {
    throw new Error("Flow no está configurado: faltan FLOW_API_KEY o FLOW_SECRET_KEY")
  }

  const body: Record<string, string> = { apiKey }
  for (const [key, value] of Object.entries(params)) body[key] = String(value)
  body.s = sign(body, secret)

  const url = new URL(`${FLOW_API}/${service}`)
  const init: RequestInit = { cache: "no-store", signal: AbortSignal.timeout(15_000) }

  if (method === "GET") {
    for (const [key, value] of Object.entries(body)) url.searchParams.set(key, value)
  } else {
    init.method = "POST"
    init.headers = { "content-type": "application/x-www-form-urlencoded" }
    init.body = new URLSearchParams(Object.entries(body))
  }

  const response = await fetch(url, init)
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>

  if (!response.ok) {
    const message = typeof json.message === "string" ? json.message : "Error de Flow"
    throw new FlowError(message, Number(json.code ?? response.status))
  }

  return json as T
}

const FLOW_TIME_ZONE = "America/Santiago"

/** Desfase de Chile respecto de UTC en un instante dado (cambia con el verano). */
function chileOffset(instant: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: FLOW_TIME_ZONE,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant))

  const field = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  const asUtc = Date.UTC(
    field("year"),
    field("month") - 1,
    field("day"),
    field("hour") % 24,
    field("minute"),
    field("second"),
  )

  return asUtc - instant
}

/**
 * Flow entrega las fechas como `yyyy-mm-dd hh:mm:ss` en hora de Chile y sin zona.
 * Interpretarlas tal cual depende del reloj del servidor (en Vercel corre en UTC y
 * quedaban 3 horas antes), así que se convierten explícitamente desde Chile.
 */
export function flowDate(value: string): Date | null {
  // La documentación de Flow escribe el formato como `yyyy-mm-dd hh:mm.ss`, pero
  // la API responde con dos puntos: se aceptan ambos separadores de segundos.
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})[:.](\d{2})$/.exec(value.trim())
  if (!match) return null

  const wall = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6]),
  )

  // Dos pasadas: el desfase de Chile cambia con el horario de verano.
  let instant = wall - chileOffset(wall)
  instant = wall - chileOffset(instant)

  return new Date(instant)
}

/** Precios y planes. El monto se puede mover por entorno sin tocar código. */
export type PaidPlan = "pro" | "business" | "agencia"
export type BillingPeriod = "mensual" | "anual"

export function isPaidPlan(value: unknown): value is PaidPlan {
  return value === "pro" || value === "business" || value === "agencia"
}

export function isBillingPeriod(value: unknown): value is BillingPeriod {
  return value === "mensual" || value === "anual"
}

/**
 * Planes de pago de Ecocupon en Flow.
 *
 * IMPORTANTE: Los planId deben coincidir con los que ya existen en la cuenta de
 * Flow (o crearse con esos IDs). Los slugs internos de Ecocupon (pro, business)
 * son distintos de los IDs de Flow: no cambies los planId sin antes asegurarte
 * de que el plan correspondiente exista en Flow o de borrarlo.
 *
 *   pro      → plan Emprendedor · mensual $9.000 | anual $80.000
 *              Flow planId verificados en portal: ecocupon-pro-mensual / ecocupon-pro-anual
 *              IVA: Flow emite boleta con IVA incluido. El monto configurado ($9.000)
 *              es el cobrado por Flow. No existe un plan Ecommerce ni Agencia en Flow;
 *              el plan Jumpseller se crea automáticamente si no existe.
 *   business → plan Ecommerce · solo mensual $29.900
 *              Flow planId: ecocupon-jumpseller-mensual (se crea en Flow si no existe)
 *
 * Suscripciones existentes: los suscriptores a ecocupon-pro-mensual y
 * ecocupon-pro-anual conservan sus condiciones económicas ($9.000 y $80.000).
 * El callback valida flowAmounts() — si se cambia un monto aquí, los cobros de
 * suscripciones existentes al importe anterior quedarán marcados como "amount"
 * ignorado. No cambiar los importes de planes vigentes sin verificar suscriptores.
 *
 * Los precios se pueden mover por variable de entorno sin tocar código.
 */
export const FLOW_PLANS: Record<PaidPlan, Partial<Record<BillingPeriod, {
  planId: string
  name: string
  amount: number
  interval: 3 | 4
}>>> = {
  pro: {
    mensual: {
      planId: process.env.FLOW_PLAN_ID_INSTAGRAM_MONTHLY ?? "ecocupon-pro-mensual",
      name: "Ecocupon Emprendedor mensual",
      // Precio verificado en el portal de Flow: $9.000 (IVA incluido).
      // No era $9.900 — ese era un valor de referencia sin verificar.
      // flowAmounts() lo usa para validar cobros del callback; cambiar este
      // valor rompe la conciliación de suscripciones existentes.
      amount: Number(process.env.FLOW_PRICE_INSTAGRAM_MONTHLY ?? process.env.FLOW_PRICE_MONTHLY ?? 9000),
      interval: 3,
    },
    anual: {
      planId: process.env.FLOW_PLAN_ID_INSTAGRAM_ANNUAL ?? "ecocupon-pro-anual",
      name: "Ecocupon Emprendedor anual",
      // Precio verificado en el portal de Flow: $80.000 (IVA incluido).
      amount: Number(process.env.FLOW_PRICE_INSTAGRAM_ANNUAL ?? process.env.FLOW_PRICE_ANNUAL ?? 80000),
      interval: 4,
    },
  },
  business: {
    mensual: {
      planId: process.env.FLOW_PLAN_ID_JUMPSELLER_MONTHLY ?? "ecocupon-jumpseller-mensual",
      name: "Ecocupon Ecommerce mensual",
      amount: Number(process.env.FLOW_PRICE_JUMPSELLER_MONTHLY ?? 29900),
      interval: 3,
    },
  },
  // Agencia no tiene cobro automático habilitado en Flow; se contrata por
  // WhatsApp y se activa manualmente. No definir ningún periodo aquí:
  // subscribe.ts rechaza planes sin entrada en FLOW_PLANS[plan][period].
  agencia: {},
}

/** Todos los importes configurados: la validación del callback los acepta. */
export function flowAmounts(): number[] {
  const amounts: number[] = []
  for (const periods of Object.values(FLOW_PLANS)) {
    for (const entry of Object.values(periods)) {
      if (entry) amounts.push(entry.amount)
    }
  }
  return amounts
}

export interface FlowCustomer {
  customerId: string
}

export interface FlowCardRegister {
  url: string
  token: string
}

export interface FlowCardStatus {
  status: string
  customerId: string
  creditCardType?: string
  last4CardDigits?: string
}

export interface FlowSubscription {
  subscriptionId: string
  status: number
  period_end?: string
  next_invoice_date?: string
  subscription_end?: string
  cancel_at?: string | null
  invoices?: { id: number; status: number; amount?: string | number }[]
}

export interface FlowPaymentStatus {
  flowOrder: number
  commerceOrder?: string
  status: number
  amount?: string | number
  payer?: string
  subscriptionId?: string | number
  paymentData?: { date?: string }
}

export interface FlowPlan {
  planId: string
  name: string
  amount: number
  currency: string
  interval: number
  interval_count: number
  status?: number
}

/** Crea el plan si todavía no existe en la cuenta de Flow; avisa si el importe difiere. */
export async function ensurePlan(
  plan: PaidPlan,
  period: BillingPeriod,
): Promise<NonNullable<(typeof FLOW_PLANS)[PaidPlan][BillingPeriod]>> {
  const entry = FLOW_PLANS[plan]?.[period]
  if (!entry) {
    throw new Error(`El plan ${plan} no ofrece el periodo ${period}.`)
  }

  let existing: FlowPlan | null = null
  try {
    existing = await flowCall<FlowPlan>("plans/get", { planId: entry.planId })
  } catch (error) {
    // Código 1001 = plan no existe en Flow: lo creamos.
    // Cualquier otro error (401, 5xx, red) no es un plan faltante y se propaga.
    if (!(error instanceof FlowError) || error.code !== 1001) throw error
  }

  if (existing) {
    // Plan encontrado: verificar que el importe coincide. Una discrepancia
    // indica que el portal de Flow fue modificado manualmente y el código
    // no lo sabe — el callback podría estar rechazando cobros reales.
    const flowAmount = Number(existing.amount)
    if (Number.isFinite(flowAmount) && flowAmount !== entry.amount) {
      console.error("[flow] discrepancia de importe en plan existente", {
        planId: entry.planId,
        configurado: entry.amount,
        enFlow: flowAmount,
        accion: "ajustar FLOW_PRICE_* en variables de entorno o modificar el plan en Flow",
      })
    }
    return entry
  }

  await flowCall(
    "plans/create",
    {
      planId: entry.planId,
      name: entry.name,
      amount: entry.amount,
      currency: "CLP",
      interval: entry.interval,
      interval_count: 1,
      urlCallback: `${SITE_URL}/api/flow/callback`,
    },
    "POST",
  )

  return entry
}

/** Id del cliente en Flow; se crea una sola vez por usuario. */
export async function ensureCustomer(
  user: { id: string; email?: string | null; user_metadata?: Record<string, unknown> | null },
  existing: string | null,
): Promise<string> {
  if (existing) return existing

  const businessName =
    typeof user.user_metadata?.business_name === "string" && user.user_metadata.business_name.trim()
      ? user.user_metadata.business_name.trim()
      : user.email?.split("@")[0] || "Comercio Ecocupon"

  const customer = await flowCall<FlowCustomer>(
    "customer/create",
    { name: businessName, email: user.email ?? "", externalId: user.id },
    "POST",
  )

  return customer.customerId
}

/** URL de Flow donde el cliente enrola su tarjeta. */
export async function startCardRegister(
  customerId: string,
  plan: PaidPlan,
  period: BillingPeriod,
): Promise<string> {
  const register = await flowCall<FlowCardRegister>(
    "customer/register",
    {
      customerId,
      url_return: `${SITE_URL}/api/flow/registro?periodo=${period}&plan=${plan}`,
    },
    "POST",
  )

  return `${register.url}?token=${register.token}`
}