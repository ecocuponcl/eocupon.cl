import { PublicCoupons } from "./public-coupons"
import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { pageMetadata } from "@/lib/seo"
import styles from "../commerce.module.css"

export const metadata = pageMetadata({ title: "EcoCupón MCP · Prueba pública", description: "Consulta promociones reales de la cuponera desde tu teléfono, sin instalar aplicaciones ni iniciar sesión.", path: "/integraciones" })

export default function ProductPage() {
  return <EcoPage>
    <EcoHeader/>
    <main className={"eco-container "+styles.main}>
      <section className={styles.detail}>
        <p className={styles.kicker}>EcoCupón MCP · Prueba pública</p>
        <h1>Prueba EcoCupón MCP.</h1>
        <p>Consulta promociones reales de la cuponera desde tu teléfono, sin instalar aplicaciones ni iniciar sesión.</p>
        <PublicCoupons/>
        <h2 className="mt-12">Conecta tu agente</h2>
        <p>Usa Streamable HTTP con la herramienta pública de lectura <code>list_public_coupons</code>.</p>
        <code>https://www.ecocupon.cl/api/mcp</code>
        <p>También puedes probar 11 herramientas con datos simulados en la beta local.</p>
        <div className={styles.actions}>
          <Link className="eco-btn eco-btn--primary" href="https://github.com/ecocuponcl/eocupon.cl/tree/dev/creative-v2/mcp">Ver el piloto MCP</Link>
          <Link href="/cuponera">Ver cuponera →</Link>
        </div>
      </section>
    </main>
    <EcoFooter/>
  </EcoPage>
}
