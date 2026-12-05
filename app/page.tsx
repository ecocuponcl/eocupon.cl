import { pageMetadata } from "@/lib/seo"
import { LandingSdr, SDR_META } from "./recicla/landing"

export const metadata = pageMetadata({ ...SDR_META, path: "/" })

export default function HomePage() {
  return <LandingSdr />
}
