export type TrialPlan = "pro" | "business"

export const TRIAL_LABELS: Record<TrialPlan, string> = { pro: "Pro", business: "Business" }

export function isTrialPlan(value: unknown): value is TrialPlan {
  return value === "pro" || value === "business"
}
