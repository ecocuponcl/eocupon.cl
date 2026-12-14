import { pageMetadata } from "@/lib/seo"
import { LandingSdr, SDR_META } from "./landing"

export const metadata = pageMetadata({ ...SDR_META, path: "/reciclaje" })

export default function ReciclaPage() {
  return <LandingSdr />
}