// Preferences only: never use this metadata to authorize a plan or provider.
export const ONBOARDING_KEY = "ecocupon_onboarding_v1"
export type SalesChannel = "emprendedor" | "ecommerce" | "otros"
export type Assistant = "chatgpt" | "claude" | "gemini" | "none"
export type Design = "own" | "canva"
export type Preferences = { channel: SalesChannel; assistant: Assistant; design: Design; completed: boolean }
export function readPreferences(value: unknown): Preferences | null {
  if (!value || typeof value !== "object") return null
  const v = value as Record<string, unknown>
  if (v.channel !== "emprendedor" && v.channel !== "ecommerce" && v.channel !== "otros") return null
  if (v.assistant !== "chatgpt" && v.assistant !== "claude" && v.assistant !== "gemini" && v.assistant !== "none") return null
  if (v.design !== "own" && v.design !== "canva") return null
  if (typeof v.completed !== "boolean") return null
  return {channel:v.channel, assistant:v.assistant, design:v.design, completed:v.completed}
}
export function defaultPreferences(plan: string): Preferences {
  return {channel: plan === "business" || plan === "agencia" ? "ecommerce" : "emprendedor", assistant:"none", design:"own", completed:false}
}
export function primaryRoute(channel: SalesChannel, plan: string) {
  return channel === "ecommerce" && plan !== "free" ? "/integraciones?onboarding=jumpseller#comercios" : "/dashboard/crear"
}
export function recommendedPlan(channel: SalesChannel) { return channel === "ecommerce" ? "Ecommerce" : "Emprendedor" }
