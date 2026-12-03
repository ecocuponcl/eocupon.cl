import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Códigos de prueba",
  robots: { index: false, follow: false },
}

export default function DevCodigosLayout({ children }: { children: React.ReactNode }) {
  return children
}