import type { Metadata } from "next"
import { requireDevPlanOwner } from "@/lib/dev/owner"

export const metadata: Metadata = {
  title: "Códigos de prueba",
  robots: { index: false, follow: false },
}

export default async function DevCodigosLayout({ children }: { children: React.ReactNode }) {
  await requireDevPlanOwner("/dev/codigos")
  return children
}
