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
  title: "Ecocupon.cl · Stickers QR, descuentos y fidelización",
  absoluteTitle: true, path: "/",
  description: "Crea cupones digitales para tu comercio. Pon un sticker QR en vitrinas, productos o envíos y mide los canjes de cada promoción.",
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
  return <Link href="/cuponera" className={styles.sticker} aria-label="Abrir la cuponera de Ecocupon.cl">
    <strong>Ecocupon.cl</strong>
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
          <p className={styles.kicker}>Stickers QR para comercios</p>
          <h1>Convierte cada sticker en una oportunidad de venta.</h1>
          <p>Conecta tus productos y espacios con descuentos y recompensas. Tus clientes escanean el QR y tú puedes ver cuántos canjean el beneficio.</p>
          <div className={styles.actions}>
            <Link className="eco-btn eco-btn--primary" href="/auth/registro">Crear mi primer cupón</Link>
            <Link className="eco-btn eco-btn--quiet" href="/stickers">Comprar stickers QR ↗</Link>
          </div>
        </div>
        <div className={styles.photo}>
          <Image src="/fotos/mercado-stand-in.jpg" fill priority sizes="(max-width: 800px) 92vw, 46vw" alt="Puestos comerciales de un mercado al aire libre"/>
          <Sticker/>
        </div>
      </section>
      <section className={styles.steps} aria-label="Cómo funciona">
        <div><strong>01 · Conecta</strong>Vincula el QR a tu cupón digital.</div>
        <div><strong>02 · Incentiva</strong>Define el descuento y sus condiciones.</div>
        <div><strong>03 · Mide</strong>Revisa las visitas y los canjes por cupón.</div>
      </section>
      <section className={styles.uses}>
        <h2>¿Dónde pondrías tu primer sticker?</h2>
        <div className={styles.grid}>{uses.map(([title,body,href])=>
          <Link key={title} href={href}><strong>{title} ↗</strong>{body}</Link>)}</div>
      </section>
      <section className={styles.bottom}>
        <h2>De la primera compra a la próxima visita.</h2>
        <div className={styles.actions}>
          <Link href="/cuponera">Explorar cupones →</Link>
          <Link href="/planes">Ver planes →</Link>
          <Link href="/creative">Creative · En desarrollo →</Link>
          <Link href="/integraciones">Integraciones · Piloto →</Link>
        </div>
      </section>
    </main>
    <EcoFooter/>
  </EcoPage>
}
