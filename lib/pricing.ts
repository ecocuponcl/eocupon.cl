import "server-only"
/** Precios y planes. El monto se puede mover por entorno sin tocar código. */
export type PaidPlan = "pro" | "business"
export type BillingPeriod = "mensual" | "anual"

export function isPaidPlan(value: unknown): value is PaidPlan {
  return value === "pro" || value === "business"
}

export function isBillingPeriod(value: unknown): value is BillingPeriod {
  return value === "mensual" || value === "anual"
}

export const FLOW_PLANS: Record<
  PaidPlan,
  Partial<
    Record<
      BillingPeriod,
      {
        planId: string
        name: string
        amount: number
        interval: 3 | 4
      }
    >
  >
> = {
  pro: {
    mensual: {
      planId: process.env.FLOW_PLAN_ID_INSTAGRAM_MONTHLY ?? "ecocupon-pro-mensual",
      name: "Ecocupon Instagram mensual",
      amount: Number(process.env.FLOW_PRICE_INSTAGRAM_MONTHLY ?? process.env.FLOW_PRICE_MONTHLY ?? 9000),
      interval: 3,
    },
    anual: {
      planId: process.env.FLOW_PLAN_ID_INSTAGRAM_ANNUAL ?? "ecocupon-pro-anual",
      name: "Ecocupon Instagram anual",
      amount: Number(process.env.FLOW_PRICE_INSTAGRAM_ANNUAL ?? process.env.FLOW_PRICE_ANNUAL ?? 80000),
      interval: 4,
    },
  },
  business: {
    mensual: {
      planId: process.env.FLOW_PLAN_ID_JUMPSELLER_MONTHLY ?? "ecocupon-jumpseller-mensual",
      name: "Ecocupon Jumpseller mensual",
      amount: Number(process.env.FLOW_PRICE_JUMPSELLER_MONTHLY ?? 29900),
      interval: 3,
    },
  },
}

export function amountCLP(plan: PaidPlan | "agencia", period: BillingPeriod = "mensual") {
  const amount = plan === "agencia" ? 59900 : FLOW_PLANS[plan][period]?.amount
  if (!amount || !Number.isSafeInteger(amount) || amount < 1) throw new Error("Precio inválido")
  return amount
}

export function price(plan: PaidPlan | "agencia", period: BillingPeriod = "mensual") {
  return "$" + amountCLP(plan, period).toLocaleString("es-CL")
}
export const monthlySuffix = "/mes"
