import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { pageMetadata } from "@/lib/seo"
import { SITE_URL } from "@/lib/site-url"
import styles from "./commerce.module.css"

export const metadata = pageMetadata({
  title: "EcoCupon.cl · Promociones que conectan con tus clientes",
  absoluteTitle: true, path: "/",
  description: "Convierte productos y servicios en promociones digitales. Conecta tu catálogo o crea un cupón con QR, comparte tus ofertas y mide los canjes.",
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

export default function HomePage() {
  return <EcoPage>
    <EcoHeader/>
    <main className={"eco-container "+styles.main}>
      <section className={styles.hero}>
        <div>
          <p className={styles.kicker}>Marketing para comercios y servicios</p>
          <h1>Tu catálogo. Más oportunidades de venta.</h1>
          <p>Convierte tus productos y servicios en promociones que atraen clientes.</p>
          <p>Conecta tu catálogo o crea una oferta propia. Comparte tus cupones y mide las visualizaciones y los canjes.</p>
          <p className={styles.note}>Comienza gratis con Ecocupon. No necesitas una tienda online.</p>
          <div className={styles.actions}>
            <Link className="eco-btn eco-btn--primary" href="/auth/registro">Crear mi cuenta gratis</Link>
            <Link className="eco-btn eco-btn--quiet" href="/integraciones">Ver integraciones</Link>
          </div>
        </div>
        <div className="rounded-3xl bg-[#142d24] p-6 text-white sm:p-10">
          <p className="text-sm font-semibold text-lime-300">DEL PRODUCTO A LA PROMOCIÓN</p>
          <div className="mt-6 grid gap-3">
            <div className="rounded-xl bg-white/10 p-4"><strong>01 · Tu producto o servicio</strong><p className="mt-1 text-sm text-white/80">Catálogo conectado o fotografía propia.</p></div>
            <div className="rounded-xl bg-white/10 p-4"><strong>02 · Tu oferta</strong><p className="mt-1 text-sm text-white/80">Beneficio, vigencia, imagen y destino comercial.</p></div>
            <div className="rounded-xl bg-lime-200 p-4 text-[#142d24]"><strong>03 · Tu cliente</strong><p className="mt-1 text-sm">Compra en tu tienda o canjea mediante QR.</p></div>
          </div>
        </div>
      </section>
      <section className={styles.steps} aria-label="Cómo funciona">
        <div><strong>01 · Crea</strong>Define tu beneficio, vigencia y condiciones.</div>
        <div><strong>02 · Comparte</strong>Publícalo en Instagram, WhatsApp o con un sticker QR.</div>
        <div><strong>03 · Fideliza</strong>Registra obtenciones y canjes; sincroniza emails autorizados con Omnisend.</div>
      </section>
      <section className={styles.uses}>
        <h2>Promociones para cada tipo de negocio</h2>
        <div className={styles.grid}>{uses.map(([title,body,href])=>
          <Link key={title} href={href}><strong>{title} ↗</strong>{body}</Link>)}</div>
      </section>
      <section className={styles.bottom}>
        <h2>Con tienda online o sin ella, empieza con una oferta.</h2>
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
