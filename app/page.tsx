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
  title: "EcoCupon.cl · Vende hoy. Haz que te vuelvan a comprar.",
  absoluteTitle: true, path: "/",
  description:
    "Para ferias, emprendimientos y tiendas de Chile: crea promociones con IA, comparte en Instagram y WhatsApp y haz que tus clientes vuelvan con un QR.",
  image: {
    url: SITE_URL + "/fotos/mercado-stand-in.jpg",
    alt: "Comerciante presenta sus productos en un mercado",
  },
})

// ── Recorridos comerciales ────────────────────────────────────────────────────
const withEcommerce = [
  "Conecta tu tienda Jumpseller",
  "Selecciona el producto que quieres promocionar",
  "Define el descuento, la vigencia y las condiciones",
  "Prepara una imagen en Creative o Canva y compártela",
  "El cliente abre la promoción en EcoCupon y puede continuar a tu tienda",
]

const withoutEcommerce = [
  "Sube la fotografía de tu producto o servicio",
  "Escribe el nombre, la descripción y el beneficio",
  "EcoCupon genera un cupón con código QR",
  "Comparte en Instagram, WhatsApp o imprime el sticker",
  "El cliente abre el cupón y tu comercio valida el canje",
]

// ── Casos de uso ─────────────────────────────────────────────────────────────
const uses = [
  ["Ferias libres", "Entrega un QR para que tus clientes vuelvan en la próxima feria.", "/stickers"],
  ["Vitrinas", "Ofrece un descuento de bienvenida a quien pasa frente a tu tienda.", "/stickers"],
  ["Despachos", "Incluye un incentivo para la próxima compra en cada pedido.", "/stickers"],
  ["Productos", "Promociona tus artículos y facilita la próxima compra.", "/cuponera"],
  ["Servicios", "Entrega un beneficio a los asistentes para su próxima reserva.", "/stickers"],
  ["Fidelización", "Premia las visitas frecuentes con una tarjeta digital de sellos.", "/planes"],
  ["Reciclaje", "Recompensa la entrega de materiales en los puntos de tu programa.", "/reciclaje"],
] as const

// ── QR del sticker ────────────────────────────────────────────────────────────
function Sticker() {
  const grid = QRCode.create(SITE_URL + "/cuponera", { errorCorrectionLevel: "M" }).modules
  const cells = Array.from(grid.data, (bit, i) =>
    bit ? `M${i % grid.size} ${Math.floor(i / grid.size)}h1v1h-1z` : ""
  ).join("")
  return (
    <Link href="/cuponera" className={styles.sticker} aria-label="Abrir la cuponera de EcoCupon">
      <strong>EcoCupon</strong>
      <svg aria-hidden="true" viewBox={`-4 -4 ${grid.size + 8} ${grid.size + 8}`} shapeRendering="crispEdges">
        <path d={cells} fill="#092f28" />
      </svg>
      <span>Ver descuentos ↗</span>
    </Link>
  )
}

// ── Paso numerado ─────────────────────────────────────────────────────────────
function Step({ n, text }: { n: number; text: string }) {
  return (
    <li className={styles.journeyStep}>
      <span className={styles.stepNum}>{n}</span>
      <span>{text}</span>
    </li>
  )
}

export default function HomePage() {
  return (
    <EcoPage>
      <EcoHeader />
      <main className={"eco-container " + styles.main}>

        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <section className={styles.hero}>
          <div>
            <p className={styles.kicker}>Ferias, emprendimientos y tiendas de Chile</p>
            <h1>Vende hoy.<br /><span className={styles.heroAccent}>Haz que te vuelvan a comprar.</span></h1>
            <p className={styles.lead}>Una foto de lo que vendes, una oferta y un QR para que tus clientes vuelvan. Desde tu celular, sin tener que crear una tienda online.</p>
            <div className={styles.assistantStrip} aria-label="Asistentes para preparar tu promoción"><span>Trabaja con tu IA favorita</span><Link href="/integraciones#chatgpt">ChatGPT</Link><Link href="/integraciones#claude">Claude</Link><Link href="/integraciones#gemini">Gemini</Link></div>
            <p className={styles.note}>Prueba inicial de 7 días de Emprendedor, sin tarjeta ni renovación automática.</p>
            <div className={styles.actions}>
              <Link className="eco-btn eco-btn--primary" href="/auth/registro">
                Crear mi primera promoción
              </Link>
              <Link className="eco-btn eco-btn--quiet" href="/integraciones#asistentes">
                Cómo usar mi IA →
              </Link>
            </div>
          </div>
          <div className={styles.photo}>
            <Image
              src="/fotos/mercado-stand-in.jpg"
              fill
              sizes="(max-width: 850px) 92vw, 46vw"
              alt="Comerciante presenta sus productos en un mercado"
              priority
            />
            <div className={styles.photoLabel}>De tu puesto al celular de tu cliente</div>
            <Sticker />
          </div>
        </section>

        {/* ── Del producto a la promoción ───────────────────────────────── */}
        <section className={styles.steps} aria-label="Cómo funciona">
          <div>
            <strong>1. Toma una foto</strong>
            De lo que vendes. Pide a tu IA ideas para la promoción o escribe tu oferta.
          </div>
          <div>
            <strong>2. Crea y comparte</strong>
            EcoCupon crea el cupón. Prepara la imagen y compártela por Instagram o WhatsApp.
          </div>
          <div>
            <strong>3. Haz que vuelvan</strong>
            El cliente abre el enlace o escanea el QR. Valida el canje y consulta los resultados.
          </div>
        </section>

        {/* ── Dos recorridos comerciales ────────────────────────────────── */}
        <section className={styles.journeys} aria-label="Dos formas de empezar">
          <div className={styles.journeyHead}>
            <h2>¿Cómo vendes hoy?</h2>
            <p className={styles.lead}>
              Con tienda online o sin ella, EcoCupon convierte tu oferta en una
              promoción lista para compartir. Si vendes por otros canales, puedes usar tu catálogo sincronizado en Jumpseller o cargar tus propios datos y fotos.
            </p>
          </div>

          <div className={styles.journeyGrid}>
            {/* Sin ecommerce */}
            <article className={styles.journeyCard + " " + styles.journeyCardAlt}>
              <header className={styles.journeyCardHead}>
                <span className={styles.journeyTag + " " + styles.journeyTagQr}>
                  Sin tienda online
                </span>
                <h3>Vendo en una feria o por redes</h3>
                <p>
                  Tienes un puesto, un emprendimiento o vendes por Instagram. Sube una foto, crea tu oferta y comparte el cupón. Puedes preparar tu imagen en Canva con tu propia cuenta.
                </p>
              </header>
              <ol className={styles.journeyList}>
                {withoutEcommerce.map((step, i) => (
                  <Step key={i} n={i + 1} text={step} />
                ))}
              </ol>
              <footer className={styles.journeyCardFoot}>
                <Link className="eco-btn eco-btn--primary" href="/auth/registro">
                  Crear mi promoción
                </Link>
                <Link className="eco-btn eco-btn--quiet" href="/cuponera">
                  Ver ejemplos →
                </Link>
              </footer>
            </article>

            {/* Con ecommerce */}
            <article className={styles.journeyCard}>
              <header className={styles.journeyCardHead}>
                <span className={styles.journeyTag + " " + styles.journeyTagEco}>
                  Con tienda online
                </span>
                <h3>Importa tu catálogo y promociona</h3>
                <p>
                  Conecta Jumpseller y selecciona el producto que quieres
                  promocionar. EcoCupon autocompleta los datos del catálogo y conserva la referencia a su foto. Puedes crear tu publicidad en Creative o importar una imagen de Canva.
                </p>
              </header>
              <ol className={styles.journeyList}>
                {withEcommerce.map((step, i) => (
                  <Step key={i} n={i + 1} text={step} />
                ))}
              </ol>
              <footer className={styles.journeyCardFoot}>
                <Link className="eco-btn eco-btn--primary" href="/auth/registro">
                  Conectar mi tienda
                </Link>
                <Link className="eco-btn eco-btn--quiet" href="/integraciones">
                  Ver integraciones →
                </Link>
              </footer>
            </article>

          </div>
        </section>

        <section className={styles.iaExample} aria-labelledby="ia-example-title">
          <div>
            <h2 id="ia-example-title">Háblale a tu IA como hablas con un cliente</h2>
            <p>Usa ChatGPT, Claude o Gemini para preparar ideas, fotos y textos. Si tu asistente admite la conexión a EcoCupon, sigue su guía; si no, copia el resultado a la web.</p>
            <div className={styles.actions}><Link className="eco-btn eco-btn--primary" href="/integraciones#asistentes">Ver cómo conectar mi IA</Link><Link href="/integraciones#canva">Diseñar en Canva →</Link></div>
          </div>
          <div className={styles.promptCard}>
            <span>Ejemplo de petición</span>
            <p>«Vendo mermeladas artesanales en una feria. Ayúdame a preparar una oferta para que mis clientes vuelvan la próxima semana. Necesito una imagen y un texto para WhatsApp e Instagram».</p>
            <Link href="/auth/registro">Crear el cupón de mi promoción →</Link>
          </div>
        </section>

        {/* ── Canales y difusión ───────────────────────────────────────── */}
        <section className={styles.channels} aria-label="Canales de difusión">
          <div className={styles.channelsText}>
            <h2>Que no se pierda tu próxima venta</h2>
            <p>
              Comparte tu publicidad en Instagram, WhatsApp o imprime
              un sticker QR para tu local. Consulta las visualizaciones y los canjes
              registrados por cada cupón.
            </p>
            <p>Video publicitario: beta interna. Lo anunciaremos si supera las pruebas.</p>
            <div className={styles.actions}>
              <Link className="eco-btn eco-btn--primary" href="/auth/registro">
                Empezar ahora
              </Link>
              <Link className="eco-btn eco-btn--quiet" href="/planes">
                Ver planes →
              </Link>
            </div>
          </div>
          <ul className={styles.channelList}>
            {[
              { label: "Instagram", detail: "Imagen publicitaria lista para compartir", icon: "📸" },
              { label: "WhatsApp", detail: "Enlace al cupón para compartir", icon: "💬" },
              { label: "Sticker QR", detail: "Imprimible para vitrinas y embalajes", icon: "🏷️" },
              { label: "Enlace", detail: "Abre la promoción desde cualquier canal", icon: "🔗" },
            ].map(({ label, detail, icon }) => (
              <li key={label} className={styles.channelItem}>
                <span className={styles.channelIcon}>{icon}</span>
                <div>
                  <strong>{label}</strong>
                  <span>{detail}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.channels} aria-label="EcoCupon Agencia">
          <div className={styles.channelsText}>
            <h2>Para quienes hacen marketing de varios negocios</h2>
            <p>
              EcoCupon Agencia es nuestra próxima etapa: coordinar campañas de clientes
              con asistentes IA, desde la investigación hasta las promociones y sus resultados.
            </p>
            <p className={styles.note}>En preparación. Gestión multicomercio y conectores de análisis sujetos a certificación.</p>
            <div className={styles.actions}>
              <Link className="eco-btn eco-btn--primary" href="/precios#agencia">Conocer Plan Agencia</Link>
              <Link className="eco-btn eco-btn--quiet" href="/integraciones#agencia">Ver cómo funcionará →</Link>
            </div>
          </div>
          <ul className={styles.channelList}>
            {[
              { label: "Investiga", detail: "Detecta oportunidades comerciales y visibilidad", icon: "🔎" },
              { label: "Crea y comparte", detail: "Promociones, publicidad con QR y enlaces", icon: "🎯" },
              { label: "Mide y mejora", detail: "Visitas, canjes y análisis de tráfico autorizado", icon: "📈" },
            ].map(({ label, detail, icon }) => (
              <li key={label} className={styles.channelItem}>
                <span className={styles.channelIcon} aria-hidden="true">{icon}</span>
                <div><strong>{label}</strong><span>{detail}</span></div>
              </li>
            ))}
          </ul>
        </section>

        {/* ── Casos de uso ──────────────────────────────────────────────── */}
        <section className={styles.uses}>
          <h2>Promociones para cada tipo de negocio</h2>
          <div className={styles.grid}>
            {uses.map(([title, body, href]) => (
              <Link key={title} href={href}>
                <strong>{title} ↗</strong>
                {body}
              </Link>
            ))}
          </div>
        </section>

        {/* ── CTA final ────────────────────────────────────────────────── */}
        <section className={styles.bottom}>
          <h2>Tu próximo cliente puede ser el que ya te compró.</h2>
          <p>
            Entrega tu QR en el puesto, incluye un enlace en tu publicación o manda la oferta por WhatsApp. Crea tu próxima promoción y mide los canjes.
          </p>
          <div className={styles.actions}>
            <Link href="/auth/registro">Crear mi cuenta →</Link>
            <Link href="/integraciones">Ver integraciones →</Link>
            <Link href="/cuponera">Explorar cupones →</Link>
          </div>
        </section>
      </main>
      <EcoFooter />
    </EcoPage>
  )
}
