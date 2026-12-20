import Image from "next/image"
import "./recicla.css"
import { ecoFontVars } from "@/components/eco-fonts"
import { ReciclaMotion } from "@/components/recicla-motion"
import { SITE_URL } from "@/lib/site-url"
import { DemoRecorrido } from "./demo-recorrido"
import { LeadForm } from "./lead-form"
import { PanelMockup } from "./panel-mockup"
import { QrSticker } from "./sticker-qr"

/** Se comparte entre `/` y `/recicla`: mismo contenido, distinta URL canónica. */
export const SDR_META = {
  title: "Ecocupon.cl · Sticker QR y software para puntos de reciclaje",
  description:
    "Sticker QR para tus puntos de reciclaje y un software que administra participantes, actividad, recompensas y canjes. Para recicladores y operadores.",
  absoluteTitle: true,
  image: {
    url: `${SITE_URL}/fotos/puntos-reciclaje.jpg`,
    width: 1800,
    height: 1199,
    alt: "Contenedores de reciclaje de distintos colores alineados en la vía pública",
  },
}

const WA = "https://wa.me/56979540471"
const WA_TEXT = `${WA}?text=${encodeURIComponent("Hola, quiero una propuesta de Ecocupon.cl SDR")}`

const SOFTWARE = [
  {
    title: "Puntos y stickers",
    text: "Cada punto con su sticker, identificado y activo desde el primer día.",
  },
  {
    title: "Participantes",
    text: "Quién participa, en qué punto y con qué frecuencia vuelve.",
  },
  {
    title: "Recompensas y cupones",
    text: "Beneficios con código y QR, listos para canjear en el comercio.",
  },
  {
    title: "Canjes por comercio",
    text: "El comercio confirma el canje y el programa controla la repetición.",
  },
  {
    title: "Reportes y exportación",
    text: "Actividad y canjes en CSV para tu reporte o rendición.",
  },
]

const ESTADO = [
  {
    label: "Ya funciona",
    items: ["Registro de participantes", "Cupones con código y QR", "Recompensas y canjes", "Panel de indicadores"],
  },
  {
    label: "En conexión",
    items: ["Validación de entregas con operadores", "Trazabilidad de kilos por material"],
  },
  {
    label: "En desarrollo",
    items: ["Campañas patrocinadas", "Catálogo de recompensas", "Reportes de impacto"],
  },
]

const FAQ = [
  {
    q: "¿El vecino descarga una app?",
    a: "No. Escanea el sticker o abre el link y participa desde el navegador del teléfono.",
  },
  {
    q: "¿Quién valida los kilos?",
    a: "El operador que recibe el material. Ecocupon.cl registra la actividad y los canjes asociados al punto.",
  },
  {
    q: "¿Cuánto cuesta?",
    a: "Se arma según cuántos puntos y stickers necesitas: implementación, stickers QR y suscripción mensual.",
  },
]

export function LandingSdr() {
  return (
    <div className={`eco-sdr ${ecoFontVars}`}>
      <header className="nav">
        <div className="wrap">
          <a className="brand" href="#top" aria-label="Ecocupon.cl SDR, inicio">
            <span className="dot" aria-hidden="true">♻</span> Ecocupon.cl&nbsp;<span className="brand-sdr">SDR</span>
          </a>
          <nav className="nav-links" aria-label="Secciones">
            <a href="#sticker">Sticker</a>
            <a href="#software">Software</a>
            <a href="#servicio">Servicio</a>
            <a href="#comercios">Comercios</a>
          </nav>
          <a className="btn btn--primary btn--sm" href="#piloto">Solicitar propuesta</a>
        </div>
      </header>

      <main id="top">
        <ReciclaMotion />

        <section className="hero">
          <div className="wrap hero-grid">
            <div className="hero-copy">
              <span className="eyebrow">Sistema de Devolución y Recompensa</span>
              <h1>Identifica. Incentiva. Fideliza.</h1>
              <p className="lede">
                Sticker QR para tus puntos de reciclaje y un software que administra participantes,
                actividad y canjes.
              </p>
              <p className="lede lede-sub">
                Para empresas de reciclaje y operadores que ya reciben materiales y necesitan que más
                personas participen y vuelvan.
              </p>
              <div className="hero-ctas">
                <a className="btn btn--primary" href="#piloto">Solicitar propuesta comercial</a>
                <a className="btn btn--ghost" href="#sticker">Ver el recorrido</a>
              </div>
              <p className="hero-note">
                <span className="pill">Etapa piloto</span> Sin app para el vecino · sin costo para el comercio
              </p>
            </div>

            <figure className="hero-media">
              <Image
                src="/fotos/puntos-reciclaje.jpg"
                alt="Contenedores de reciclaje de distintos colores alineados en la vía pública"
                fill
                priority
                sizes="(max-width: 900px) 100vw, 46vw"
              />
              <span className="hero-media__tag">Imagen de referencia</span>
              <div className="hero-stick">
                <QrSticker />
              </div>
            </figure>
          </div>
        </section>

        <section className="section" id="sticker">
          <div className="wrap">
            <div className="head head--wide">
              <span className="eyebrow">El sticker</span>
              <h2>Un sticker en el punto y todo el programa en el teléfono.</h2>
              <p>
                El QR identifica el punto de reciclaje y abre la experiencia de participación. La
                persona no descarga nada.
              </p>
            </div>

            <DemoRecorrido />
          </div>
        </section>

        <section className="section section--tight" id="software">
          <div className="wrap soft-grid">
            <div className="soft-copy">
              <span className="eyebrow">El software</span>
              <h2>La operación del programa, en un solo panel.</h2>
              <ul className="soft-list">
                {SOFTWARE.map((item) => (
                  <li key={item.title}>
                    <b>{item.title}</b>
                    <span>{item.text}</span>
                  </li>
                ))}
              </ul>
            </div>

            <PanelMockup />
          </div>
        </section>

        <section className="state-band" aria-label="Estado del producto">
          <div className="wrap">
            <p className="state-intro">
              <span className="eyebrow">Estado real</span>
              Lo decimos antes de que lo preguntes: una visión amplia no debería sonar a funciones que
              todavía no existen.
            </p>
            <div className="state-row">
              {ESTADO.map((col) => (
                <div key={col.label} className={col.label === "Ya funciona" ? "state is-ok" : "state"}>
                  <span className="state-tag">{col.label}</span>
                  <ul>
                    {col.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="section" id="servicio">
          <div className="wrap">
            <div className="head">
              <span className="eyebrow">Cómo se contrata</span>
              <h2>Implementación, stickers y suscripción mensual.</h2>
              <p>
                Cada operador tiene puntos y alcances distintos. La propuesta se arma con lo que
                necesitas, sin precios fijos en el sitio.
              </p>
            </div>

            <div className="svc-row">
              <div className="svc"><span className="num">01</span><h3>Implementación</h3><p>Puesta en marcha de la plataforma y configuración del programa.</p></div>
              <div className="svc"><span className="num">02</span><h3>Stickers QR</h3><p>Provisión y configuración de los stickers que identifican cada punto.</p></div>
              <div className="svc"><span className="num">03</span><h3>Suscripción mensual</h3><p>Uso del software para administrar participantes, actividad y canjes.</p></div>
              <div className="svc"><span className="num">04</span><h3>Servicios opcionales</h3><p>Campañas, recompensas y acciones de participación.</p></div>
            </div>

            <div className="svc-cta">
              <a className="btn btn--primary" href="#piloto">Solicitar propuesta comercial</a>
              <span>La propuesta depende del alcance: puntos, stickers y comercios.</span>
            </div>
          </div>
        </section>

        <section className="band" aria-labelledby="piloto-band">
          <Image
            src="/fotos/operacion-reciclaje.jpg"
            alt="Personas separando envases en contenedores durante una jornada de reciclaje"
            fill
            sizes="100vw"
          />
          <div className="wrap band__inner">
            <div className="band__copy">
              <span className="eyebrow eyebrow--light">El piloto</span>
              <h2 id="piloto-band">Recicla-Ya opera la recepción y la validación.</h2>
              <p>
                Ecocupon.cl administra el programa: puntos, participantes, recompensas y canjes. Recicla-Ya
                recibe los materiales y valida tipo y kilos de cada entrega.
              </p>
            </div>
          </div>
        </section>

        <section className="section" id="comercios">
          <div className="wrap ec-split">
            <figure className="ec-split__fig">
              <Image
                src="/fotos/clasificacion.jpg"
                alt="Dos personas clasificando envases y botellas en un espacio de trabajo"
                fill
                sizes="(max-width: 900px) 100vw, 40vw"
              />
              <span className="ec-split__tag">Imagen de referencia</span>
            </figure>

            <div className="ec-split__copy">
              <span className="eyebrow">Comercios y marcas</span>
              <h2>La recompensa sale del comercio local.</h2>
              <p>
                Cada comercio define su beneficio y confirma el canje. Las marcas financian campañas y
                ven la participación medida por el programa.
              </p>
              <ul className="ec-rows">
                <li><b>Comercios</b><span>Cupón canjeable en el local. Sin costo por participar.</span></li>
                <li><b>Marcas y patrocinadores</b><span>Campañas con datos de participación y canjes.</span></li>
                <li><b>Municipios</b><span>Pilotos acotados a una comuna, con reporte.</span></li>
              </ul>
              <a className="btn btn--primary" href="#piloto">Sumar mi comercio</a>
            </div>
          </div>
        </section>

        <section className="section section--tight faq-band" id="preguntas">
          <div className="wrap">
            <div className="head"><span className="eyebrow">Antes de hablar</span><h2>Tres dudas frecuentes.</h2></div>
            <div className="faq3">
              {FAQ.map((item) => (
                <div key={item.q} className="qa">
                  <h3>{item.q}</h3>
                  <p>{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="section pilot" id="piloto">
          <div className="wrap pilot-grid">
            <div className="pilot-copy">
              <span className="eyebrow">Propuesta comercial</span>
              <h2>Cuéntanos cuántos puntos tienes.</h2>
              <p>
                Déjanos tus datos y armamos el alcance: puntos, stickers, comercios y fechas. Si
                prefieres, escríbenos directo por WhatsApp.
              </p>
              <div className="contact-lines">
                <span className="eyebrow">Contacto directo</span>
                <a className="big" href={WA_TEXT} target="_blank" rel="noopener">WhatsApp +56 9 7954 0471</a>
                <a href="mailto:ecocupon.cl@gmail.com">ecocupon.cl@gmail.com</a>
              </div>
            </div>
            <LeadForm />
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap">
          <div>
            <div className="brand brand--foot"><span className="dot" aria-hidden="true">♻</span> Ecocupon.cl <span className="brand-sdr">SDR</span></div>
            <p>Sticker QR y software SDR para empresas de reciclaje, operadores y municipios. En el piloto, con Recicla-Ya como operador aliado.</p>
          </div>
          <div>
            <h4>Contacto</h4>
            <ul>
              <li><a href={WA} target="_blank" rel="noopener">WhatsApp +56 9 7954 0471</a></li>
              <li><a href="mailto:ecocupon.cl@gmail.com">ecocupon.cl@gmail.com</a></li>
            </ul>
          </div>
          <div>
            <h4>Sitios</h4>
            <ul>
              <li><a href="/cupones">Producto de cupones</a></li>
              <li><a href="/recomendados">Recomendados</a></li>
              <li><a href="https://recicla-ya.cl" target="_blank" rel="noopener">recicla-ya.cl</a></li>
              <li><a href="/privacidad">Privacidad</a></li>
            </ul>
          </div>
        </div>
        <div className="wrap foot-bottom">
          <span>© {new Date().getFullYear()} Ecocupon.cl SDR · Programa piloto</span>
          <p className="credits">
            Fotografías de referencia con licencia libre:{" "}
            <a href="https://www.pexels.com/license/" target="_blank" rel="noopener">Pexels</a> y{" "}
            <a href="https://unsplash.com/license" target="_blank" rel="noopener">Unsplash</a>. No
            corresponden a instalaciones ni operaciones propias.
          </p>
        </div>
      </footer>

      <a className="fab" href={WA_TEXT} target="_blank" rel="noopener" aria-label="Escríbenos por WhatsApp">
        <span className="fab-label">Escríbenos</span>
        <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="M16 3C8.8 3 3 8.8 3 16c0 2.3.6 4.4 1.6 6.3L3 29l6.9-1.6A13 13 0 0 0 16 29c7.2 0 13-5.8 13-13S23.2 3 16 3zm0 23.6c-2 0-3.9-.6-5.5-1.6l-.4-.2-4.1 1 1.1-4-.3-.4A10.5 10.5 0 0 1 5.4 16C5.4 10.1 10.1 5.4 16 5.4S26.6 10.1 26.6 16 21.9 26.6 16 26.6zm5.8-7.9c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.5-1.6-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.5c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5 0-.2-.7-1.7-.9-2.3-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.2.2 2 3.1 4.9 4.3.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.5-.1 1.9-.8 2.1-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.2-.6-.4z" /></svg>
      </a>
    </div>
  )
}