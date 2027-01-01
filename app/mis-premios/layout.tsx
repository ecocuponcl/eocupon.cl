import type { Metadata } from "next"
export const metadata: Metadata = {
  title: "Mis premios",
  manifest: "/mis-premios/manifest.webmanifest",
  robots: {index:false,follow:false},
}
export default function MyRewardsLayout({children}:{children:React.ReactNode}) {
  return children
}
