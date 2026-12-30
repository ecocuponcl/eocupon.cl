// Ejemplos limitados al contrato MCP publicado/declarado. No ejecutan acciones.
export type CommercialPrompt = { title: string; prompt: string }

const account: CommercialPrompt = {
  title: "Conoce tu comercio y tu plan",
  prompt: "Consulta mi cuenta EcoCupon, mi plan, los cupos disponibles y mis promociones. Indícame qué acciones puedo hacer ahora sin modificar nada.",
}

const creative: CommercialPrompt = {
  title: "Prepara publicidad para una oferta",
  prompt: "Consulta mis cupones y mi saldo Creative. Ayúdame a preparar una imagen comercial con mi foto real, logo, descuento, código y enlace. Usa composición sin IA por defecto y confirma el consumo de cupo antes de generar.",
}

const results: CommercialPrompt = {
  title: "Revisa resultados",
  prompt: "Consulta las métricas de mis cupones. Distingue vistas, activaciones y canjes de compras verificadas. Sugiere qué promoción mejorar sin publicar ni alterar datos.",
}

export function commercialPrompts(catalogEnabled: boolean): CommercialPrompt[] {
  return [
    account,
    catalogEnabled ? {
      title: "Encuentra oportunidades en el catálogo",
      prompt: "Consulta el catálogo de mi comercio conectado a EcoCupon. Identifica productos y variantes con stock conocido, incluidos los que tienen pocas unidades. Sugiere una promoción con datos reales, sin asumir margen, rotación ni descuentos válidos. Prepara un borrador solo cuando lo confirme y no publiques ni cambies el checkout.",
    } : {
      title: "Prepara una promoción para mi negocio",
      prompt: "Ayúdame a definir una promoción para mi negocio usando una foto propia y condiciones claras. Consulta primero mi plan y mis cupones; no inventes información ni publiques sin mi confirmación.",
    },
    creative,
    results,
  ]
}

// Stock nulo puede representar inventario ilimitado o desconocido.
// La señal de 1–5 unidades es orientativa, no una recomendación de descuento.
export function stockGuidance(stock: number | null): string | null {
  if (stock === null || !Number.isFinite(stock) || stock < 0 || !Number.isInteger(stock)) return null
  if (stock === 0) return "Sin stock informado: comprueba disponibilidad antes de promocionar."
  if (stock <= 5) return "Pocas unidades: revisa disponibilidad y margen antes de ofrecer un descuento."
  return null
}
