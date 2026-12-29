import Link from "next/link"
import Image from "next/image"
import { PromotionGallery } from "@/components/promotion-gallery"
import { JsonLd } from "@/components/json-ld"
import { pageMetadata, faqJsonLd } from "@/lib/seo"
import { FLOW_PLANS } from "@/lib/flow"
import { trialCampaignLimit, trialPilotRestricted } from "@/lib/trial/config"
import { trialPath } from "@/lib/trial/navigation"
import "./conversion-landing.css"

export const metadata = pageMetadata({
  title: "EcoCupon.cl · Tu próxima promoción, lista para compartir",
  absoluteTitle: true,
  path: "/",
  description: "Crea promociones para tu negocio con una foto, un beneficio, un QR y un enlace. Comparte por tus canales y consulta los canjes registrados, con o sin tienda online.",
})

const steps = [
  { title: "Elige lo que quieres promocionar", description: "Sube una foto o selecciona un producto de tu catálogo conectado." },
  { title: "Define una oferta", description: "Agrega beneficio, vigencia y condiciones. Obtén un cupón con QR y enlace." },
  { title: "Comparte y mide", description: "Descarga la imagen, comparte el enlace y registra los canjes desde tu cuenta." },
]

const formatClp = (amount: number) => "$" + amount.toLocaleString("es-CL")

export default function HomePage() {
  const publicTrial = Boolean(trialCampaignLimit()) && !trialPilotRestricted()
  const trialHref = publicTrial ? trialPath(null, "pro") : "/auth/registro"
  const trialCopy = publicTrial
    ? "Valida tu correo para activar tu prueba · Sin tarjeta ni renovación automática"
    : "7 días de prueba de Emprendedor · Sin tarjeta ni renovación automática"
  const trialNote = publicTrial
    ? "Valida tu correo y recibe un cupón para activar la prueba. No hay cobro ni renovación automática."
    : "La prueba inicial de Emprendedor dura 7 días, sin tarjeta ni renovación automática."
  const faq = [
    { q: "¿Necesito una tienda online?", a: "No. Puedes usar tus fotos y datos de productos o servicios y compartir las promociones en tus canales." },
    { q: "¿Tengo que pagar para probar?", a: trialNote + " Revisa las condiciones vigentes en la página de precios." },
    { q: "¿EcoCupon publica automáticamente en mis redes?", a: "La difusión disponible es manual mediante imagen y enlace. La publicación automática requiere certificación adicional." },
    { q: "¿Cómo sabe mi comercio que un cupón fue usado?", a: "El cliente abre el cupón o muestra su QR. El comercio registra la validación y puede consultar los canjes registrados." },
    { q: "¿También puedo usar IA para preparar la promoción?", a: "Sí. Puedes usar tus propias herramientas para preparar textos e imágenes y llevarlos a EcoCupon. La generación de imágenes integrada depende de disponibilidad, plan y saldo." },
  ]
  return (
    <div className="ec-conversion">
      <JsonLd data={faqJsonLd(faq)} />
      <a className="skip" href="#contenido">Saltar al contenido</a>
      <div className="notice">{trialCopy}</div>
      <nav className="nav" aria-label="Principal">
        <div className="wrap">
          <Link className="brand" href="/">
            <Image src="/icon.svg?v=brand2" width={30} height={30} alt="" unoptimized />
            EcoCupon.cl
          </Link>
          <div className="navlinks">
            <a href="#como-funciona">Cómo funciona</a>
            <a href="#planes">Planes</a>
            <Link href="/integraciones">Integraciones</Link>
            <Link href="/auth/login">Ingresar</Link>
            <Link className="btn dark smallbtn" href={trialHref}>Empezar <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </nav>
      <main id="contenido">
        <section className="hero">
          <div className="wrap">
            <div>
              <p className="eyebrow">Promociones digitales para tu negocio</p>
              <h1>Tu próxima promoción, <span>lista para compartir.</span></h1>
              <p className="lead">Convierte una foto de tu producto o servicio en una oferta con QR y enlace. Compártela, registra los canjes y descubre qué promociones funcionan.</p>
              <div className="actions">
                <Link className="btn primary" href={trialHref}>Crear mi primera promoción <span aria-hidden="true">↗</span></Link>
                <a className="btn outline" href="#como-funciona">Ver cómo funciona</a>
              </div>
              <p className="trust"><span>✓ Con o sin tienda online</span><span>✓ Desde tu celular</span></p>
            </div>
            <PromotionGallery />
          </div>
        </section>
        <section className="quick" aria-label="Beneficios">
          <div className="wrap"><span>Imagen para redes</span><span>QR y enlace</span><span>Canjes medibles</span></div>
        </section>
        <section className="section" id="como-funciona">
          <div className="wrap video-layout">
            <div className="reel">
              <video controls playsInline preload="metadata" poster="/marketing/ecocupon-poster.jpg" aria-label="Video publicitario de EcoCupon.cl, textos integrados" src="/marketing/ecocupon-vertical.mp4">
                Tu navegador no admite video. <a href="/marketing/ecocupon-vertical.mp4">Ver video</a>.
              </video>
            </div>
            <div>
              <p className="eyebrow darktext">Así de simple</p>
              <h2>Una foto. Una oferta. Una promoción.</h2>
              <p className="description">No necesitas dominar diseño ni crear una tienda nueva para empezar.</p>
              <div className="steps">
                {steps.map((step, index) => (
                  <div key={step.title} className="step">
                    <span className="step-num" aria-hidden="true">{index + 1}</span>
                    <div><strong>{step.title}</strong><p>{step.description}</p></div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
        <section className="section darksection" id="negocios">
          <div className="wrap">
            <div className="section-head"><h2>Elige cómo vendes hoy.</h2><p>Usa la misma plataforma, vendas en persona, por redes o en una tienda online.</p></div>
            <div className="cards">
              <article className="card imagecard">
                <Image src="/fotos/mercado-stand-in.jpg" width={1920} height={1442} sizes="(max-width: 560px) 92vw, 50vw" alt="Comerciantes atendiendo clientes en un mercado" />
                <div className="cardcontent">
                  <h3>Vendo por redes o en mi local</h3>
                  <p>Sube tus propias fotos y crea promociones de productos o servicios. Comparte el enlace en tus canales o imprime el QR.</p>
                  <Link className="btn dark" href={trialHref}>Empezar sin tienda ↗</Link>
                </div>
              </article>
              <article className="card imagecard">
                <Image className="catalogPhoto" src="/marketing/ecocupon-poster.jpg" width={800} height={800} sizes="(max-width: 560px) 92vw, 50vw" alt="Producto de ejemplo de un catálogo de ecommerce" />
                <div className="cardcontent">
                  <h3>Ya tengo una tienda online</h3>
                  <p>Conecta tu tienda Jumpseller, selecciona el producto y prepara la publicidad. Conserva el enlace hacia tu tienda.</p>
                  <Link className="btn outline" href="/integraciones">Ver conexión de tienda ↗</Link>
                </div>
              </article>
            </div>
          </div>
        </section>
        <section className="section">
          <div className="wrap sample">
            <div className="sample-img"><Image src="/producto/cupon-verano20.png" width={800} height={600} alt="Ejemplo de cupón con QR y código VERANO20" unoptimized /></div>
            <div>
              <h2>No termines en la publicación.</h2>
              <p className="description">Cada promoción tiene su propio enlace y código. Consulta las visualizaciones y canjes registrados para decidir qué oferta repetir o mejorar.</p>
              <div className="metrics">
                <div className="metric"><b>240</b><span>Vistas</span></div>
                <div className="metric"><b>68</b><span>Activaciones</span></div>
                <div className="metric"><b>23</b><span>Canjes</span></div>
              </div>
              <p className="hint">Cifras ilustrativas para explicar las métricas. No son resultados de un cliente ni una garantía de ventas.</p>
            </div>
          </div>
        </section>
        <section className="section darksection" id="planes">
          <div className="wrap">
            <div className="section-head"><h2>Empieza con el plan que necesitas.</h2><p>Consulta el precio y las condiciones vigentes antes de contratar.</p></div>
            <div className="plans">
              <article className="plan feature">
                <h3>Emprendedor</h3>
                <div className="price">{formatClp(FLOW_PLANS.pro.mensual!.amount)} <small>CLP/mes</small></div>
                <p className="hint">IVA incluido · {publicTrial ? "Activa tu prueba sin tarjeta" : "7 días de prueba sin tarjeta"}</p>
                <ul><li>50 promociones al mes</li><li>QR y enlace para compartir</li><li>Piezas gráficas descargables</li><li>Visualizaciones y canjes registrados</li></ul>
                <Link className="btn dark" href={trialHref}>Probar Emprendedor ↗</Link>
              </article>
              <article className="plan">
                <h3>Ecommerce</h3>
                <div className="price">{formatClp(FLOW_PLANS.business.mensual!.amount)} <small>CLP/mes</small></div>
                <p className="hint">IVA incluido · Consulta condiciones vigentes</p>
                <ul><li>Todo lo de Emprendedor</li><li>Conexión directa de catálogo Jumpseller</li><li>Promociones asociadas a productos</li><li>Difusión manual con imagen y enlace</li></ul>
                <Link className="btn outline" href={publicTrial ? trialPath(null, "business") : "/precios"}>{publicTrial ? "Probar Ecommerce ↗" : "Ver plan Ecommerce ↗"}</Link>
              </article>
            </div>
            <p className="hint"><Link className="bodylink" href="/precios">Ver planes y condiciones actualizados</Link></p>
          </div>
        </section>
        <section className="section">
          <div className="wrap">
            <div className="section-head"><h2>Antes de empezar.</h2></div>
            <div className="faq">
              {faq.map(({ q, a }) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            </div>
          </div>
        </section>
        <section className="finalcta">
          <div className="wrap">
            <h2>Haz que tu próxima promoción cuente.</h2>
            <p>Empieza con una oferta que puedas compartir y medir.</p>
            <Link className="btn primary" href={trialHref}>Crear mi primera promoción ↗</Link>
          </div>
        </section>
      </main>
      <footer className="footer">
        <div className="wrap">
          <div>EcoCupon.cl · Promociones para tu negocio</div>
          <p className="hint">Fotografía del mercado: <a href="https://commons.wikimedia.org/wiki/File:Matin_ensoleill%C3%A9_au_march%C3%A9_de_la_Terrasse.jpg">Touam (Hervé Agnoux)</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> · Wikimedia Commons (encuadre adaptado).</p>
          <div className="links">
            <Link href="/auth/login">Ingresar</Link>
            <Link href="/cuponera">Cuponera</Link>
            <Link href="/stickers">Stickers QR</Link>
            <Link href="/reciclaje">Reciclaje</Link>
            <Link href="/precios">Precios</Link>
            <Link href="/integraciones">Integraciones</Link>
            <Link href="/privacidad">Privacidad</Link>
            <Link href="/condiciones">Condiciones</Link>
            <Link href="/eliminacion-de-datos">Eliminar datos</Link>
            <Link href="/contacto">Contacto</Link>
          </div>
        </div>
      </footer>
      <div className="sticky">
        <div><strong>{publicTrial ? "Prueba inicial" : "7 días de prueba"}</strong>Sin tarjeta</div>
        <Link className="btn dark" href={trialHref}>Crear promoción ↗</Link>
      </div>
    </div>
  )
}
