import fs from "node:fs"

/**
 * Los e2e crean cupones y usuarios: si se ejecutan contra la base de producción
 * ensucian datos reales. Este guard corta la corrida antes de tocar nada.
 *
 * `pnpm dev` carga `.env.local`, así que ese archivo es la fuente de verdad de a
 * qué base apuntarían las pruebas. Las pruebas con escritura requieren E2E_ISOLATED=1.
 */

const PRODUCCION = "vwjdfyljacoxwabtfoco"

function leerEnvLocal(): string {
  try {
    return fs.readFileSync(".env.local", "utf8")
  } catch {
    return ""
  }
}

export default async function globalSetup() {
  if (process.env.E2E_ISOLATED==="1") {
    const app=new URL(process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000")
    const db=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "")
    if (![app,db].every(url=>["127.0.0.1","localhost","[::1]"].includes(url.hostname)))
      throw new Error("E2E_ISOLATED requiere app y Supabase locales")
  }

  // El servidor de pruebas hereda el entorno del proceso, y en Next la variable
  // de entorno gana sobre `.env.local`; el guard mira lo mismo que verá la app.
  const destino = process.env.NEXT_PUBLIC_SUPABASE_URL ?? leerEnvLocal()

  if (destino.includes(PRODUCCION)) {
    throw new Error(
      "Los e2e escriben datos y la configuración apunta a la base de producción " +
        `(${PRODUCCION}). Usa una base local aislada.`,
    )
  }
}