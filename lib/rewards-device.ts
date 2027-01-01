// Guarda exclusivamente enlaces de capacidad que el usuario eligió conservar.
// No es una cuenta, ni una copia de los sellos; el servidor es la fuente de verdad.
const KEY = "ecocupon:rewards-cards:v1"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export type SavedRewardCard = { couponId: string; instanceId: string; title: string; business: string }
export function isSavedCard(value: unknown): value is SavedRewardCard {
  if (!value || typeof value !== "object") return false
  const c = value as Record<string,unknown>
  return typeof c.couponId === "string" && UUID.test(c.couponId) && typeof c.instanceId === "string" && UUID.test(c.instanceId) &&
    typeof c.title === "string" && c.title.length <= 200 && typeof c.business === "string" && c.business.length <= 200
}
export function readCardsOnDevice(): SavedRewardCard[] {
  try {
    const values = JSON.parse(localStorage.getItem(KEY) || "[]")
    return Array.isArray(values) ? values.filter(isSavedCard).slice(0,100) : []
  } catch { return [] }
}
export function saveCardOnDevice(card: SavedRewardCard): boolean {
  if (!isSavedCard(card)) return false
  try {
    localStorage.setItem(KEY, JSON.stringify([card, ...readCardsOnDevice().filter(c=>c.instanceId!==card.instanceId)].slice(0,100)))
    return true
  } catch { return false }
}
export function forgetCardOnDevice(instanceId: string): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(readCardsOnDevice().filter(c=>c.instanceId!==instanceId)))
    return true
  } catch { return false }
}
