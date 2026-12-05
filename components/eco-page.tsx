import type { ReactNode } from "react"
import { ecoFontVars } from "@/components/eco-fonts"
import "@/app/landing.css"

/** Cascarón de las páginas públicas que usan el sistema del landing (Dose). */
export function EcoPage({ children }: { children: ReactNode }) {
  return (
    <div className={`eco ${ecoFontVars}`} data-theme="dose">
      {children}
    </div>
  )
}