import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { pageMetadata } from "@/lib/seo"
import styles from "../commerce.module.css"

export const metadata = pageMetadata({ title: "Integraciones · Beta local", description: "La demo local del servidor MCP incluye 11 herramientas para explorar cupones, consultar métricas y simular campañas sin usar datos de clientes.", path: "/integraciones" })

export default function ProductPage() {
  return <EcoPage>
    <EcoHeader/>
    <main className={"eco-container "+styles.main}>
      <section className={styles.detail}>
        <p className={styles.kicker}>Integraciones · Beta local</p>
        <h1>Prueba EcoCupón con tu agente.</h1>
        <p>La demo local del servidor MCP incluye 11 herramientas para explorar cupones, consultar métricas y simular campañas sin usar datos de clientes.</p>
        <p>La prueba usa datos ficticios. La API para operaciones reales, la automatización comercial y el acceso remoto requieren configuración adicional.</p>
        <div className={styles.actions}>
          <Link className="eco-btn eco-btn--primary" href="https://github.com/ecocuponcl/eocupon.cl/tree/dev/creative-v2/mcp">Ver el piloto MCP</Link>
          <Link href="/cuponera">Ver cuponera →</Link>
        </div>
      </section>
    </main>
    <EcoFooter/>
  </EcoPage>
}
