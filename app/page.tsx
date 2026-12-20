import Link from "next/link"
import Image from "next/image"
import QRCode from "qrcode"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { pageMetadata } from "@/lib/seo"
import { SITE_URL } from "@/lib/site-url"
import styles from "./commerce.module.css"

export const metadata = pageMetadata({
  title: "Campaña de Navidad · Ecocupon",
  absoluteTitle: true, path: "/",
  description: "Impulsa tus ventas navideñas. Convierte seguidores de Instagram en clientes con cupones digitales, stickers QR y medición de cupones obtenidos y canjeados. Comienza gratis, sin tienda online.",
  image: {url: SITE_URL+"/fotos/mercado-stand-in.jpg",alt:"Comercios en un mercado al aire libre"},
})

const uses = [
  ["Vitrinas", "Ofrece un descuento de bienvenida a quien pasa frente a tu tienda.", "/stickers"],
  ["Embalajes y despachos", "Incluye un incentivo para la próxima compra en cada pedido online.", "/stickers"],
  ["Productos y góndolas", "En la ferretería, acompaña el taladro con una promoción en brocas.", "/cuponera"],
  ["Mesas y mostradores", "Premia las visitas frecuentes con una tarjeta digital de sellos.", "/planes"],
  ["Servicios y eventos", "Entrega un beneficio a los asistentes para su próxima reserva.", "/stickers"],
  ["Reciclaje", "Recompensa la entrega de materiales en los puntos de tu programa.", "/reciclaje"],
] as const

function Sticker() {
  const grid=QRCode.create(SITE_URL+"/cuponera",{errorCorrectionLevel:"M"}).modules
  const cells=Array.from(grid.data,(bit,i)=>bit ? `M${i%grid.size} ${Math.floor(i/grid.size)}h1v1h-1z` : "").join("")
  return <Link href="/cuponera" className={styles.sticker} aria-label="Abrir la cuponera de Ecocupon">
    <strong>Ecocupon</strong>
    <svg aria-hidden="true" viewBox={`-4 -4 ${grid.size+8} ${grid.size+8}`} shapeRendering="crispEdges">
      <path d={cells} fill="#092f28"/>
    </svg>
    <span>Ver descuentos ↗</span>
  </Link>
}

export default function HomePage() {
  return <EcoPage>
    <EcoHeader/>
    <main className={"eco-container "+styles.main}>
      <section className={styles.hero}>
        <div>
          <p className={styles.kicker}>Campaña de Navidad</p>
          <h1>¡Impulsa tus ventas navideñas!</h1>
          <p>Convierte seguidores de Instagram en clientes con cupones de descuento.</p>
          <p>Crea promociones digitales, compártelas en Instagram y WhatsApp, utiliza stickers QR y mide los cupones obtenidos y canjeados.</p>
          <p className={styles.note}>Comienza gratis con Ecocupon. No necesitas una tienda online.</p>
          <div className={styles.actions}>
            <Link className="eco-btn eco-btn--primary" href="/auth/registro">Crear mi cuenta gratis</Link>
            <Link className="eco-btn eco-btn--quiet" href="/cuponera">Explorar cupones</Link>
          </div>
        </div>
        <div className={styles.photo}>
          <Image src="/imagenes/campana-navidad-ecocupon.png" fill priority sizes="(max-width: 800px) 92vw, 46vw" alt="Comerciante prepara una promoción navideña en su tienda"/>
          <Sticker/>
        </div>
      </section>
      <section className={styles.steps} aria-label="Cómo funciona">
        <div><strong>01 · Crea</strong>Define tu beneficio, vigencia y condiciones.</div>
        <div><strong>02 · Comparte</strong>Publícalo en Instagram, WhatsApp o con un sticker QR.</div>
        <div><strong>03 · Fideliza</strong>Registra obtenciones y canjes; sincroniza emails autorizados con Omnisend.</div>
      </section>
      <section className={styles.uses}>
        <h2>¿Dónde pondrías tu primer sticker?</h2>
        <div className={styles.grid}>{uses.map(([title,body,href])=>
          <Link key={title} href={href}><strong>{title} ↗</strong>{body}</Link>)}</div>
      </section>
      <section className={styles.bottom}>
        <h2>Instagram atrae. Ecocupon incentiva. Omnisend ayuda a fidelizar.</h2>
        <p>El cliente puede solicitar el cupón sin compartir su email. Si acepta recibir novedades del comercio, Ecocupon registra el consentimiento y puede enviar el contacto autorizado a Omnisend. Social Capture de Omnisend es una opción avanzada de pago.</p>
        <div className={styles.actions}>
          <Link href="/auth/registro">Crear mi cuenta gratis →</Link>
          <Link href="/integraciones">Ver integraciones opcionales →</Link>
          <Link href="/cuponera">Explorar cupones →</Link>
        </div>
      </section>
    </main>
    <EcoFooter/>
  </EcoPage>
}
