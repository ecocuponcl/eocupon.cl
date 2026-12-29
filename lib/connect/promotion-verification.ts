/**
 * Conservative read-only check against Jumpseller's official PromotionFields.
 * A matching product/gross percentage is not a guarantee of checkout eligibility:
 * customer restrictions, stacking, variant prices and other store rules still apply.
 */
export function assessStorePromotion(records: unknown, expected: {
  code: string; productId: string; discount: number; expiresAt: string | null
}, now = Date.now()) {
  if (!Array.isArray(records)) throw new Error("Respuesta de promociones inválida")
  const matching = records.map(row => row?.promotion).filter(p =>
    p && Array.isArray(p.coupons) && p.coupons.some((c: any) => c?.code === expected.code))
  if (!matching.length) return { matched: false, reasons: ["No se encontró ese código en la tienda."] }
  if (matching.length !== 1) return { matched: false, reasons: ["El código aparece en más de una promoción. Revísalo en la tienda."] }
  const p = matching[0]
  const code = p.coupons.find((c: any) => c?.code === expected.code)
  const reasons: string[] = []
  if (p.status !== "active" || p.enabled !== true) reasons.push("La promoción no está activa.")
  if (p.discount_target !== "categories" || !Array.isArray(p.products) ||
      !p.products.some((product: any) => String(product?.id) === expected.productId))
    reasons.push("No se pudo confirmar el producto seleccionado en el descuento.")
  if (typeof p.discount_amount_percent !== "number" || p.discount_amount_percent !== expected.discount ||
      Number(p.discount_amount_fix || 0) !== 0)
    reasons.push("El porcentaje del descuento no coincide.")
  if (p.begins_at && (!Number.isFinite(Date.parse(p.begins_at)) || Date.parse(p.begins_at) > now))
    reasons.push("La promoción aún no empieza o su fecha no es válida.")
  if (p.expires_at && (!Number.isFinite(Date.parse(p.expires_at)) || Date.parse(p.expires_at) <= now))
    reasons.push("La promoción venció o su fecha no es válida.")
  if (["date", "both"].includes(p.lasts) && !p.expires_at) reasons.push("No se pudo comprobar la fecha límite.")
  if (expected.expiresAt && p.expires_at &&
      (!Number.isFinite(Date.parse(expected.expiresAt)) || Date.parse(p.expires_at) < Date.parse(expected.expiresAt)))
    reasons.push("La vigencia en la tienda termina antes que la oferta de EcoCupon.")
  if (!expected.expiresAt && p.expires_at) reasons.push("La tienda tiene una fecha límite que no figura en EcoCupon.")
  if (Number(code.usage_limit) > 0 && Number(code.times_used) >= Number(code.usage_limit))
    reasons.push("El código alcanzó su límite de uso.")
  if (Number(p.max_times_used) > 0 && Number(p.times_used) >= Number(p.max_times_used))
    reasons.push("La promoción alcanzó su límite de uso.")
  return { matched: reasons.length === 0, reasons }
}
