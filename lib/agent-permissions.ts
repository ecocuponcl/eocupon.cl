export const capabilities = {
  read: "Leer datos de cuenta, cupones y métricas",
  draft: "Crear cupones",
  link: "Vincular productos Jumpseller",
  publish: "Publicar promociones públicas en Instagram",
  creative: "Consultar y previsualizar piezas privadas",
  generate: "Cargar fotos, consumir saldo y guardar piezas",
  share: "Compartir y revocar enlaces públicos de piezas",
} as const
export type Capability = keyof typeof capabilities
export const toolPermissions: Record<string, Capability> = {
  get_account: "read",
  list_coupons: "read",
  get_coupon_metrics: "read",
  create_coupon: "draft",
  link_jumpseller_product: "link",
  publish_to_instagram: "publish",
}
export function creativePermission(action: string, mode: string | undefined, write: boolean): Capability {
  if (!write) return "creative"
  return action === "pieces" && (mode === "links" || mode === "revoke") ? "share" : "generate"
}
