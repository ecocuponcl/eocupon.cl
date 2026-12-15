import { isTrialPlan, type TrialPlan } from "./plans"

export const trialUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function trialPath(ref?: string | null, plan?: TrialPlan | null) {
  const params = new URLSearchParams()
  if (ref && trialUuid.test(ref)) params.set("ref", ref.toLowerCase())
  if (isTrialPlan(plan)) params.set("plan", plan)
  return "/prueba" + (params.size ? "?" + params.toString() : "")
}

export function trialReturnTo(value: string | null) {
  if (value === "/prueba") return value
  if (!value?.startsWith("/prueba?") || value.length > 110) return null
  const params = new URLSearchParams(value.slice("/prueba?".length))
  const ref = params.get("ref")
  const plan = params.get("plan")
  if ((!ref && !plan) || (ref && !trialUuid.test(ref)) || (plan && !isTrialPlan(plan))) return null
  if (params.size !== Number(Boolean(ref)) + Number(Boolean(plan))) return null
  return trialPath(ref, isTrialPlan(plan) ? plan : null)
}

export function browserTrialReturnTo() {
  return trialReturnTo(new URLSearchParams(window.location.search).get("next"))
}

export function trialAuthLink(path: string, next: string | null) {
  if (!next) return path
  return path + (path.includes("?") ? "&" : "?") + new URLSearchParams({ next }).toString()
}
