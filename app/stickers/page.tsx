import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { pageMetadata } from "@/lib/seo"
import styles from "../commerce.module.css"

export const metadata = pageMetadata({ title: "Stickers QR · Venta por cotización", description: "Pega un QR en tu vitrina, cada despacho o el mostrador. Al escanearlo, el cliente abre tu cupón y consulta las condiciones.", path: "/stickers" })

export default function ProductPage() {
  return <EcoPage>
    <EcoHeader/>
    <main className={"eco-container "+styles.main}>
      <section className={styles.detail}>
        <p className={styles.kicker}>Stickers QR · Venta por cotización</p>
        <h1>Un descuento al alcance de la cámara.</h1>
        <p>Pega un QR en tu vitrina, cada despacho o el mostrador. Al escanearlo, el cliente abre tu cupón y consulta las condiciones.</p>
        <p>Para cotizar, indica cuántos stickers necesitas, el tamaño y dónde los vas a pegar. Confirmaremos el precio y el plazo antes de imprimir. Usa un cupón distinto por ubicación si quieres comparar canjes.</p>
        <div className={styles.actions}>
          <Link className="eco-btn eco-btn--primary" href="https://wa.me/56979540471?text=Hola%2C%20quiero%20cotizar%20stickers%20QR.%20Cantidad%3A%20%20Tama%C3%B1o%3A%20%20Uso%3A%20">Cotizar stickers por WhatsApp</Link>
          <Link href="/cuponera">Ver cuponera →</Link>
        </div>
      </section>
    </main>
    <EcoFooter/>
  </EcoPage>
}
