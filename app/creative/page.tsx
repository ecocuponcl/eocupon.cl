import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { pageMetadata } from "@/lib/seo"
import styles from "../commerce.module.css"

export const metadata = pageMetadata({ title: "Creative · En desarrollo", description: "El piloto de EcoCupón Creative combina la foto de tu producto con los datos de tu cupón en formatos 1:1, 4:5 y 9:16.", path: "/creative" })

export default function ProductPage() {
  return <EcoPage>
    <EcoHeader/>
    <main className={"eco-container "+styles.main}>
      <section className={styles.detail}>
        <p className={styles.kicker}>Creative · En desarrollo</p>
        <h1>Una foto, tres formatos para tu promoción.</h1>
        <p>El piloto de EcoCupón Creative combina la foto de tu producto con los datos de tu cupón en formatos 1:1, 4:5 y 9:16.</p>
        <p>Estamos probando la composición y la vista previa. La generación con IA y la conexión de un proveedor propio aún no están disponibles al público.</p>
        <div className={styles.actions}>
          <Link className="eco-btn eco-btn--primary" href="/contacto">Consultar por el piloto</Link>
          <Link href="/cuponera">Ver cuponera →</Link>
        </div>
      </section>
    </main>
    <EcoFooter/>
  </EcoPage>
}
