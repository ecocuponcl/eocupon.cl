import { Schibsted_Grotesk, Instrument_Sans, DM_Mono } from "next/font/google"

/**
 * Tipografías del sitio público. Se cargan una sola vez y viajan como
 * variables CSS (`--eco-display`, `--eco-body`, `--eco-mono`), así que
 * cualquier página que use `ecoFontVars` hereda el mismo sistema.
 */
const display = Schibsted_Grotesk({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--eco-display",
  display: "swap",
})

const body = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--eco-body",
  display: "swap",
})

const mono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--eco-mono",
  display: "swap",
})

export const ecoFontVars = `${display.variable} ${body.variable} ${mono.variable}`