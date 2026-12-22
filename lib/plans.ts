/**
 * Límites por plan. Fuente única para la interfaz y para el servidor.
 *
 * Modelo comercial 2026-12-21:
 *   Plan Instagram  → slug 'pro'     
 *   Plan Jumpseller → slug 'business'
 *   Plan Agencia    → slug 'agencia'  (habilitación pendiente)
 *
 * 'free' deja de ser una oferta pública. Permanece como estado interno de una
 * cuenta sin suscripción vigente (o con la prueba vencida) y conserva sus topes
 * históricos; la interfaz pública ya no lo muestra.
 *
 * El límite mensual de cupones se aplica además en la base
 * (`enforce_plan_limits`), porque el cliente inserta cupones directo contra
 * PostgREST: un chequeo sólo en React se salta con una petición a mano.
 */
export type PlanType = "free" | "pro" | "business" | "agencia"

export interface PlanLimits {
  label: string
  /** Cupones por mes calendario. `null` = sin límite. */
  couponsPerMonth: number | null
  /** Logo del negocio en el cupón. */
  logo: boolean
  /** Tarjeta de premios para fidelizar clientes. */
  loyalty: boolean
  /** Integración de Instagram (conexión y publicación directa). */
  instagram: boolean
  /** Integración de Jumpseller (catálogo y cupones por producto). */
  jumpseller: boolean
  /** Publicación social mediante la infraestructura de Publora. */
  publishing: boolean
  /** Administración de comercios gestionados (Publora Agency). Pendiente. */
  agencyWorkspace: boolean
}

/** Días del plan Instagram que recibe una cuenta nueva. */
export const TRIAL_DAYS = 7

export const PLAN_LIMITS: Record<PlanType, PlanLimits> = {
  free: {
    label: "Básica",
    couponsPerMonth: 3,
    logo: false,
    loyalty: false,
    instagram: false,
    jumpseller: false,
    publishing: false,
    agencyWorkspace: false,
  },
  pro: {
    label: "Instagram",
    couponsPerMonth: 50,
    logo: true,
    loyalty: true,
    instagram: true,
    jumpseller: false,
    publishing: true,
    agencyWorkspace: false,
  },
  business: {
    label: "Jumpseller",
    couponsPerMonth: null,
    logo: true,
    loyalty: true,
    instagram: true,
    jumpseller: true,
    publishing: true,
    agencyWorkspace: false,
  },
  agencia: {
    label: "Agencia",
    couponsPerMonth: null,
    logo: true,
    loyalty: true,
    instagram: true,
    jumpseller: true,
    publishing: true,
    agencyWorkspace: false,
  },
}

/** Slugs vendibles. `free` no se suscribe: es el estado interno sin plan. */
export type PaidPlan = "pro" | "business" | "agencia"

export function isPaidPlan(value: unknown): value is PaidPlan {
  return value === "pro" || value === "business" || value === "agencia"
}

export function normalizePlan(value: string | null | undefined): PlanType {
  return value === "pro" || value === "business" || value === "agencia"
    ? value
    : "free"
}

/** Una prueba vigente da las funciones del plan Instagram sin cambiar el plan guardado. */
export function effectivePlan(
  value: string | null | undefined,
  trialEndsAt: string | null | undefined,
  planEndsAt?: string | null,
): PlanType {
  const plan = normalizePlan(value)

  if (plan !== "free" && (!planEndsAt || Date.parse(planEndsAt) > Date.now())) return plan
  return trialEndsAt && Date.parse(trialEndsAt) > Date.now() ? "pro" : "free"
}

export const PLAN_RANK: Record<PlanType, number> = { free: 0, pro: 1, business: 2, agencia: 3 }

export function limitsFor(value: string | null | undefined): PlanLimits {
  return PLAN_LIMITS[normalizePlan(value)]
}

/** Días que quedan de prueba; 0 si no hay o ya venció. */
export function trialDaysLeft(trialEndsAt: string | null | undefined): number {
  if (!trialEndsAt) return 0
  const end = new Date(trialEndsAt).getTime()
  if (!Number.isFinite(end)) return 0
  const left = Math.ceil((end - Date.now()) / 86_400_000)
  return left > 0 ? left : 0
}

export function providerAllowed(plan: PlanType, provider: "instagram" | "jumpseller" | "omnisend" | "publora") {
  if (provider === "omnisend") return true
  const limits = limitsFor(plan)
  return provider === "publora" ? limits.publishing : limits[provider]
}
