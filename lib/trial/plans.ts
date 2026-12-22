import {PLAN_LIMITS} from "../plans"
export type TrialPlan = "pro" | "business"

export const TRIAL_LABELS: Record<TrialPlan, string> = { pro: PLAN_LIMITS.pro.label, business: PLAN_LIMITS.business.label }

export function isTrialPlan(value: unknown): value is TrialPlan {
  return value === "pro" || value === "business"
}
