/**
 * Límites por plan. Fuente única para la interfaz y para el servidor.
 *
 * Modelo comercial 2026-12-27 (precios verificados en portal de Flow):
 *   Plan Emprendedor → slug 'pro'      · $9.000/mes (IVA incluido) | $80.000/año
 *                      Flow planId: ecocupon-pro-mensual / ecocupon-pro-anual
 *   Plan Ecommerce   → slug 'business' · $29.900/mes (IVA incluido)
 *                      Flow planId: ecocupon-jumpseller-mensual
 *   Plan Agencia    → slug 'agencia'  · $59.900/mes (referencia, cobro no habilitado)
 *
 * Nota IVA: los importes en Flow son con IVA incluido (boleta electrónica).
 * No existe plan Ecommerce ni Agencia en el portal de Flow; solo los planes
 * ecocupon-pro-mensual ($9.000) y ecocupon-pro-anual ($80.000) están confirmados.
 * El plan Jumpseller se crea automáticamente desde el código si no existe.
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
  /** Acceso al servidor MCP privado con asistentes externos (Claude, Codex). */
  assistantMcp: boolean
  /** Lectura del catálogo conectado (Jumpseller) para crear promociones. */
  catalogAccess: boolean
  /** Administración de comercios gestionados (Publora Agency). Pendiente. */
  agencyWorkspace: boolean
}

/** Días del plan Emprendedor que recibe una cuenta nueva. */
export const TRIAL_DAYS = 7

export const PLAN_LIMITS: Record<PlanType, PlanLimits> = {
  free: {
    label: "Sin plan activo",
    couponsPerMonth: 3,
    logo: false,
    loyalty: false,
    instagram: false,
    jumpseller: false,
    publishing: false,
    assistantMcp: false,
    catalogAccess: false,
    agencyWorkspace: false,
  },
  pro: {
    label: "Emprendedor",
    couponsPerMonth: 50,
    logo: true,
    loyalty: true,
    instagram: true,
    jumpseller: false,
    publishing: true,
    assistantMcp: true,
    catalogAccess: false,
    agencyWorkspace: false,
  },
  business: {
    label: "Ecommerce",
    couponsPerMonth: null,
    logo: true,
    loyalty: true,
    instagram: true,
    jumpseller: true,
    publishing: true,
    assistantMcp: true,
    catalogAccess: true,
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
    assistantMcp: true,
    catalogAccess: true,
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

/**
 * Plan efectivo para un perfil dado.
 *
 * Precedencia (de mayor a menor):
 *   1. Plan de pago vigente (plan_type + plan_ends_at en el futuro):
 *      se devuelve tal cual. Un comercio con business activo sigue siendo business
 *      aunque tenga días de trial: nunca se degrada a pro.
 *   2. Plan de pago vencido: si plan_ends_at existe y ya pasó, el plan de pago
 *      no cuenta y se pasa a evaluar el trial.
 *   3. Trial de onboarding vigente: da acceso a "pro" (nunca a business/agencia).
 *      Solo aplica si el plan de pago no está activo o no existe.
 *   4. Sin plan activo ni trial: devuelve "free".
 *
 * Cambio respecto a versiones anteriores: el trial ya NO tiene prioridad sobre
 * un plan de pago vigente. Antes: trial se evaluaba primero y tapaba business.
 * Ahora: si plan_type=business y plan_ends_at está en el futuro, se devuelve
 * business sin importar si hay trial activo.
 */
export function effectivePlan(
  value: string | null | undefined,
  trialEndsAt: string | null | undefined,
  planEndsAt?: string | null,
): PlanType {
  const plan = normalizePlan(value)

  // Plan de pago activo: tiene precedencia sobre el trial.
  // Si hay plan_ends_at en el futuro, el plan de pago está vigente y gana.
  if (plan !== "free" && planEndsAt) {
    const end = new Date(planEndsAt).getTime()
    if (Number.isFinite(end) && end > Date.now()) return plan
    // plan_ends_at existe pero ya venció → plan de pago vencido; caer al trial.
  }

  // Sin plan de pago vigente: el trial de onboarding otorga "pro".
  // No puede otorgar business ni agencia (el trial es siempre Emprendedor).
  if (trialEndsAt) {
    const end = new Date(trialEndsAt).getTime()
    if (Number.isFinite(end) && end > Date.now()) return "pro"
  }

  // Sin plan vigente ni trial: "free" si plan_ends_at está ausente o vencido.
  // Si plan !== "free" pero plan_ends_at venció, ya descendemos a free.
  if (plan !== "free" && planEndsAt) return "free"

  // plan_type = "pro"/"business"/"agencia" sin plan_ends_at = suscripción
  // en progreso o error de sincronización; devolver el plan guardado tal cual
  // (el trigger de DB y effective_plan_for también lo hacen así).
  return plan
}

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
