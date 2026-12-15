export type CouponDashboardSource = "panel" | "mis-cupones"

// Solo afecta la navegación de la vista previa. Los enlaces que se comparten
// con clientes siguen sin parámetros y jamás se usan destinos dados por la URL.
export function couponBackLink(source: string | string[] | undefined) {
  switch (source) {
    case "panel":
      return { href: "/dashboard", label: "Volver a Mis cupones" }
    case "mis-cupones":
      return { href: "/dashboard/mis-cupones", label: "Volver a Mis cupones" }
    default:
      return { href: "/cuponera", label: "Volver a la cuponera" }
  }
}
