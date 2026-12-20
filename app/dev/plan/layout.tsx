import type { Metadata } from "next"
import { requireDevPlanOwner } from "@/lib/dev/owner"

export const metadata: Metadata = {
  title: "Plan de prueba",
  robots: { index: false, follow: false },
}

export default async function DevPlanLayout({ children }: { children: React.ReactNode }) {
  await requireDevPlanOwner("/dev/plan")
  return children
}
