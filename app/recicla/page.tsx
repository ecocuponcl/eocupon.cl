import type { Metadata } from "next"
import "./recicla.css"
import { LeadForm } from "./lead-form"
import { CitizenSignup } from "./citizen-signup"
import { StickerQR } from "./sticker-qr"
import { ReciclaMotion } from "@/components/recicla-motion"

export const metadata: Metadata = {
  title: { absolute: "EcoCupon · Sticker QR y software SDR" },
  description:
    "EcoCupon identifica tus puntos de reciclaje con stickers QR y administra participantes, actividad, beneficios y canjes desde una plataforma. Para empresas de reciclaje y operadores.",
}

const WA = "https://wa.me/56979540471"
const WA_TEXT = `${WA}?text=${encodeURIComponent("Hola, quiero una propuesta de EcoCupon SDR")}`

export default function ReciclaPage() {
  return (
    <>
      <header className="nav">
        <div className="wrap">
          <a className="brand" href="#top" aria-label="EcoCupon SDR, inicio">
            <span className="dot" aria-hidden="true">♻</span> EcoCupon&nbsp;<span className="brand-sdr">SDR</span>
          </a>
          <nav className="nav-links" aria-label="Secciones">
            <a href="#sticker">Sticker</a>
            <a href="#como">Cómo funciona</a>
            <a href="#para-quien">Para quién</a>
            <a href="#servicio">Servicio</a>
          </nav>
          <a className="btn btn--primary btn--sm" href="#piloto">Solicitar propuesta</a>
        </div>
      </header>

      <main id="top">
        <ReciclaMotion />

        <section className="hero">
          <div className="wrap hero-grid">
            <div className="hero-copy">
              <span className="eyebrow">Sticker QR + Software SDR · Piloto 2026</span>
              <h1>Identifica. Incentiva. Fideliza.</h1>
              <p className="lede">Un sticker QR conecta tu punto de reciclaje con una experiencia digital de participación y recompensas.</p>
              <p className="lede lede-sub">EcoCupon administra los participantes, la actividad de cada punto y los beneficios. En el piloto, Recicla-Ya opera la recepción y validación de los materiales.</p>
              <div className="hero-ctas">
                <a className="btn btn--primary" href="#piloto">Solicitar propuesta comercial</a>
                <a className="btn btn--ghost" href={WA_TEXT} target="_blank" rel="noopener">Hablar por WhatsApp</a>
              </div>
              <p className="hero-note"><span className="pill">Etapa piloto</span> Sin app para el vecino · sin costo para el comercio · ilustración conceptual.</p>
            </div>

            <div className="hero-visual">
              <StickerQR />
            </div>
          </div>
        </section>

        <section className="stats" aria-label="Contexto del reciclaje en Chile">
          <div className="wrap">
            <div className="stat"><b data-count-to="26" data-count-suffix="%">26%</b><span>declara reciclar con frecuencia en Chile</span></div>
            <div className="stat"><b data-count-to="2" data-count-prefix="<" data-count-suffix="%">{"<"}2%</b><span>de los residuos se recicla</span></div>
            <div className="stat"><b data-count-to="8.2" data-count-decimals="1" data-count-suffix=" M t">8,2 M t</b><span>de basura se generan al año</span></div>
          </div>
          <div className="wrap"><p className="src">Contexto, no resultados del programa. Fuente: Barómetro del Reciclaje ReSimple–CADEM 2025; SINIA 2022.</p></div>
        </section>

        <section className="section" id="sticker">
          <div className="wrap sticker-wrap">
            <div className="sticker-copy">
              <span className="eyebrow">El sticker QR</span>
              <h2>El punto de reciclaje, identificado y conectado.</h2>
              <p>Cada sticker identifica un punto y lo enlaza con la plataforma. La persona lo escanea con el teléfono y entra a la experiencia de EcoCupon.</p>
              <ul className="sticker-list">
                <li><b>Identifica el punto.</b> Cada sticker corresponde a un punto de recepción concreto.</li>
                <li><b>Conecta lo físico con lo digital.</b> Del contenedor a la plataforma, sin instalar nada.</li>
                <li><b>Asocia la participación.</b> La actividad queda ligada al punto donde ocurrió.</li>
                <li><b>Habilita recompensas.</b> Desde el mismo acceso se llega a los beneficios del programa.</li>
              </ul>
              <p className="sticker-note">El QR identifica el punto y abre la experiencia digital. No mide peso ni verifica por sí solo el material depositado: esa validación la gestiona el operador según su modalidad.</p>
            </div>
            <figure className="sticker-fig">
              <StickerQR />
              <figcaption className="sticker-cap">Representación conceptual: el sticker se aplica sobre el contenedor del punto de recepción.</figcaption>
            </figure>
          </div>
        </section>

        <section className="section section--tight" id="como">
          <div className="wrap">
            <div className="head">
              <span className="eyebrow">Cómo funciona</span>
              <h2>Del sticker a la recompensa.</h2>
              <p>Seis pasos, sin app para el vecino. Cada parte hace lo suyo y la actividad queda medida.</p>
            </div>
            <div className="steps steps--six">
              <div className="step"><span className="num">PASO 01</span><h3>Identificación del punto</h3><p>La empresa identifica cada punto de reciclaje con un sticker QR único.</p><span className="who">Empresa / operador</span></div>
              <div className="step"><span className="num">PASO 02</span><h3>Escaneo y participación</h3><p>La persona escanea el QR con su teléfono y accede a EcoCupon para participar.</p><span className="who">Ciudadano</span></div>
              <div className="step"><span className="num">PASO 03</span><h3>Registro de actividad</h3><p>La plataforma registra la interacción y la asocia al punto correspondiente.</p><span className="who">EcoCupon</span></div>
              <div className="step"><span className="num">PASO 04</span><h3>Devolución y validación</h3><p>El operador gestiona la validación de la entrega según su modalidad operativa.</p><span className="who">Operador</span></div>
              <div className="step"><span className="num">PASO 05</span><h3>Beneficios y recompensas</h3><p>El participante accede a cupones y recompensas disponibles en el programa.</p><span className="who">Comercio / programa</span></div>
              <div className="step"><span className="num">PASO 06</span><h3>Gestión y seguimiento</h3><p>La empresa administra puntos, participantes, actividad y canjes.</p><span className="who">Empresa / operador</span></div>
            </div>
            <p className="steps-note">El QR identifica el punto y abre la experiencia; no certifica por sí solo la devolución. En el piloto, Recicla-Ya recibe los materiales y valida tipo y kilos.</p>
          </div>
        </section>

        <section className="section section--tight" id="para-quien">
          <div className="wrap">
            <div className="head">
              <span className="eyebrow">Para quién</span>
              <h2>El operador contrata; el resto se suma.</h2>
              <p>La plataforma está pensada para quien administra puntos de reciclaje. Comercios, marcas, municipios y ciudadanos la complementan.</p>
            </div>
            <div className="aud-grid aud-grid--eco">
              <div className="aud aud--feat aud--wide">
                <span className="tag">Empresas de reciclaje y operadores</span>
                <h3>Incentiva la participación en tus puntos y fideliza a quienes los usan.</h3>
                <p>Para operadores que ya reciben materiales y necesitan que más personas participen y vuelvan.</p>
                <ul>
                  <li>Stickers y puntos administrados desde la plataforma</li>
                  <li>Actividad y canjes asociados a cada punto</li>
                  <li>Panel para gestionar participantes y campañas</li>
                </ul>
                <a className="btn" href="#piloto">Solicitar propuesta</a>
              </div>
              <div className="aud">
                <span className="tag">Comercios</span>
                <h3>Aporta beneficios y atrae clientes.</h3>
                <p>Entra como punto de canje con una recompensa que tú defines. Sin costo por participar.</p>
                <ul>
                  <li>Cupón canjeable en tu local</li>
                  <li>Canjes confirmados y visibles</li>
                  <li>Sin operar la logística del reciclaje</li>
                </ul>
                <a className="btn btn--primary" href="#piloto">Sumar mi comercio</a>
              </div>
              <div className="aud">
                <span className="tag">Marcas y patrocinadores</span>
                <h3>Financia campañas con resultados medibles.</h3>
                <p>Para marcas que quieren activar su compromiso ambiental con datos de participación.</p>
                <ul>
                  <li>Campañas con comercios locales</li>
                  <li>Datos de participación y canjes para tu reporte</li>
                  <li>Contenido real, sin testimonios inventados</li>
                </ul>
                <a className="btn btn--primary" href="#piloto">Activar mi marca</a>
              </div>
              <div className="aud">
                <span className="tag">Municipios y organizaciones</span>
                <h3>Impulsa programas territoriales.</h3>
                <p>Para municipios que necesitan participación visible y medible en su comuna.</p>
                <ul>
                  <li>Pilotos acotados a una comuna</li>
                  <li>Comercio local activado</li>
                  <li>Reporte para rendición y comunicación</li>
                </ul>
                <a className="btn btn--primary" href="#piloto">Postular mi comuna</a>
              </div>
              <div className="aud">
                <span className="tag">Ciudadanos</span>
                <h3>Convierte tus entregas en beneficios.</h3>
                <p>Para vecinos que ya reciclan o quieren empezar, sin descargar una app.</p>
                <ul>
                  <li>Recompensas por participar en el programa</li>
                  <li>Canje en comercios de la comuna</li>
                  <li>Sin app: link o QR</li>
                </ul>
                <a className="btn btn--primary" href="#vecinos">Quiero participar</a>
              </div>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="wrap panel-wrap">
            <div className="panel-copy">
              <span className="eyebrow">Gestión y seguimiento</span>
              <h2>Tus puntos, participantes y canjes, en un panel.</h2>
              <p>La empresa ve la actividad de cada punto, los canjes confirmados y los kilos validados por el operador. No vistas ni compartidos.</p>
              <div className="chips">
                <span className="chip">Actividad por punto</span><span className="chip">Canjes por comercio</span><span className="chip">Kilos por material</span><span className="chip">Export CSV</span>
              </div>
            </div>
            <div className="panel" aria-label="Ejemplo de panel del programa">
              <div className="panel-top"><span className="t">Programa · comuna piloto</span><span className="badge">Ejemplo</span></div>
              <div className="metrics">
                <div className="metric"><b data-count-to="128">128</b><span>canjes del mes</span></div>
                <div className="metric"><b data-count-to="1.2" data-count-decimals="1" data-count-suffix=" t">1,2 t</b><span>kilos verificados</span></div>
                <div className="metric"><b data-count-to="24">24</b><span>comercios activos</span></div>
              </div>
              <div className="bars" aria-hidden="true">
                {[38, 52, 44, 66, 58, 74, 62, 86, 70, 94, 80, 100].map((h, i) => (
                  <i key={i} style={{ height: `${h}%` }} />
                ))}
              </div>
              <div className="panel-foot">Datos de ejemplo para mostrar el panel. En el piloto se llenan con canjes y kilos reales.</div>
            </div>
          </div>
        </section>

        <section className="section section--tight" id="reparto">
          <div className="wrap split">
            <div className="head" style={{ marginBottom: 0 }}>
              <span className="eyebrow">Cómo se reparte el trabajo</span>
              <h2>Una alianza operativa, no un software suelto.</h2>
              <p>EcoCupon no reemplaza la operación de reciclaje: la conecta con incentivos y comercios.</p>
            </div>
            <div className="split-table">
              <div className="split-row"><div className="k">Empresa / operador</div><div className="v">Administra sus puntos con stickers y financia el programa.</div></div>
              <div className="split-row"><div className="k">Operador aliado</div><div className="v">Recibe los materiales y valida tipo y kilos de cada entrega. En el piloto, Recicla-Ya.</div></div>
              <div className="split-row"><div className="k">EcoCupon</div><div className="v">Administra participantes, puntos, recompensas, canjes y el panel.</div></div>
              <div className="split-row"><div className="k">Comercio local</div><div className="v">Entrega la recompensa y confirma el canje. No paga por participar.</div></div>
            </div>
          </div>
        </section>

        <section className="section section--tight" id="servicio">
          <div className="wrap">
            <div className="head">
              <span className="eyebrow">Cómo se contrata</span>
              <h2>El servicio, sin precios fijos.</h2>
              <p>Cada operador tiene distintos puntos, materiales y alcance. La propuesta se arma según cuántos puntos y stickers necesitas.</p>
            </div>
            <div className="svc-grid">
              <div className="svc"><span className="num">01</span><h3>Implementación del sistema</h3><p>Puesta en marcha de la plataforma y configuración del programa.</p></div>
              <div className="svc"><span className="num">02</span><h3>Stickers QR</h3><p>Provisión y configuración de los stickers que identifican cada punto.</p></div>
              <div className="svc"><span className="num">03</span><h3>Suscripción mensual</h3><p>Uso del software para administrar participantes, actividad y canjes.</p></div>
              <div className="svc"><span className="num">04</span><h3>Servicios opcionales</h3><p>Gestión de campañas, recompensas y acciones de participación.</p></div>
            </div>
            <div className="svc-cta">
              <a className="btn btn--primary" href="#piloto">Solicitar propuesta comercial</a>
              <span>La propuesta depende del alcance: no hay precios fijos en el sitio.</span>
            </div>

            <div className="split" style={{ marginTop: "clamp(28px,4vw,44px)" }}>
              <div className="head" style={{ marginBottom: 0 }}>
                <span className="eyebrow">Con quién se complementa</span>
                <h2>Un programa que suma a otros actores.</h2>
                <p>El operador contrata el sistema; comercios, marcas, municipios y ciudadanos se suman al programa.</p>
              </div>
              <div className="split-table">
                <div className="split-row"><div className="k">Comercios</div><div className="v">Aportan cupones y beneficios para los participantes.</div></div>
                <div className="split-row"><div className="k">Marcas y patrocinadores</div><div className="v">Financian campañas y recompensas con resultados medibles.</div></div>
                <div className="split-row"><div className="k">Municipios</div><div className="v">Impulsan programas territoriales y miden la participación.</div></div>
                <div className="split-row"><div className="k">Ciudadanos</div><div className="v">Participan y usan los beneficios del programa.</div></div>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="estado">
          <div className="wrap">
            <div className="head">
              <span className="eyebrow">Estado del producto</span>
              <h2>Qué ya funciona, qué estamos conectando y qué falta desarrollar.</h2>
              <p>Preferimos decirlo antes de que lo preguntes: una visión amplia no debería sonar a funcionalidades que todavía no existen.</p>
            </div>
            <div className="state-grid">
              <div className="state-col state-col--ok">
                <span className="state-tag">Ya implementado</span>
                <ul><li>Registro de participantes</li><li>Cupones con código y QR</li><li>Recompensas y canjes</li><li>Panel de indicadores</li></ul>
              </div>
              <div className="state-col">
                <span className="state-tag">En conexión</span>
                <ul><li>Validación de devoluciones con operadores</li><li>Trazabilidad de kilos por material</li><li>Acuerdos operativos del piloto</li></ul>
              </div>
              <div className="state-col">
                <span className="state-tag">En desarrollo comercial</span>
                <ul><li>Campañas patrocinadas</li><li>Catálogo de recompensas</li><li>Reportes de impacto verificable</li></ul>
              </div>
            </div>
            <div className="editorial">
              <span className="eyebrow">El medio EcoCupon</span>
              <p>El sitio también será el lugar donde se explica y se activa el programa. Estas son las secciones que lo ordenan:</p>
              <div className="editorial-grid">
                <span>Aprende a reciclar</span><span>Dónde devolver</span><span>Recompensas</span>
                <span>Comercios aliados</span><span>Campañas y comunidad</span><span>Nuestro impacto</span>
              </div>
            </div>
          </div>
        </section>

        <section className="section section--tight">
          <div className="wrap">
            <div className="offer">
              <div>
                <span className="eyebrow" style={{ color: "#CFE8C6" }}>Oferta de piloto</span>
                <h2>90 días para probarlo en una comuna.</h2>
                <p>Un piloto acotado, con alcance definido y sin costo para los comercios. Al cierre recibes el reporte de canjes y kilos.</p>
                <ul>
                  <li>1 comuna o territorio, hasta 20 comercios</li>
                  <li>Panel de canjes y kilos verificados</li>
                  <li>Reporte final para rendición o comunicación</li>
                  <li>Propuesta económica según alcance</li>
                </ul>
              </div>
              <div className="side">
                <b>Sin resultados inventados</b>
                <span>Estamos abriendo el primer piloto. No mostramos clientes, convenios ni cifras que aún no existen: este programa se valida contigo.</span>
                <a className="btn" href="#piloto">Solicitar propuesta</a>
              </div>
            </div>
          </div>
        </section>

        <section className="section pilot" id="piloto">
          <div className="wrap pilot-grid">
            <div className="pilot-copy">
              <span className="eyebrow">Propuesta comercial</span>
              <h2>Cuéntanos sobre tus puntos de reciclaje.</h2>
              <p>Déjanos tus datos y armamos el alcance: puntos, stickers, comercios y fechas. Si prefieres, escríbenos directo por WhatsApp.</p>
              <div className="contact-lines">
                <span className="eyebrow" style={{ color: "var(--muted)" }}>Contacto directo</span>
                <a className="big" href={WA_TEXT} target="_blank" rel="noopener">WhatsApp +56 9 7954 0471</a>
                <a href="mailto:ecocupon.cl@gmail.com">ecocupon.cl@gmail.com</a>
                <span style={{ color: "var(--muted)", fontSize: ".85rem" }}>Selecciona y copia el número o el correo si el enlace no abre.</span>
              </div>
            </div>
            <LeadForm />
          </div>
        </section>

        <section className="section section--tight vecinos" id="vecinos">
          <div className="wrap vecinos-grid">
            <div className="head" style={{ marginBottom: 0 }}>
              <span className="eyebrow">Para vecinos</span>
              <h2>¿Quieres participar cuando llegue a tu comuna?</h2>
              <p>Déjanos tu comuna y tu email. Te avisamos cuando abramos un programa cerca, sin crear una cuenta ni descargar una app.</p>
            </div>
            <CitizenSignup />
          </div>
        </section>

        <section className="section" id="faq">
          <div className="wrap">
            <div className="head"><span className="eyebrow">Preguntas</span><h2>Lo que suelen preguntar.</h2></div>
            <div className="faq">
              <div className="qa"><h3>¿Qué es el sticker QR?</h3><p>Es la identificación de cada punto de reciclaje. La persona lo escanea con el teléfono y entra a EcoCupon desde ese punto. No mide peso ni verifica por sí solo el material.</p></div>
              <div className="qa"><h3>¿Qué es un SDR?</h3><p>Un Sistema de Devolución y Recompensa: la persona participa, la entrega se valida según el operador y recibe un beneficio. EcoCupon administra el circuito y lo mide.</p></div>
              <div className="qa"><h3>¿Cuánto cuesta?</h3><p>No hay un precio fijo en el sitio. La propuesta se arma según la cantidad de puntos y stickers e incluye implementación, stickers y suscripción mensual.</p></div>
              <div className="qa"><h3>¿El vecino descarga una app?</h3><p>No. Escanea el QR o usa un link y participa desde el navegador del celular.</p></div>
              <div className="qa"><h3>¿Quién verifica los kilos?</h3><p>El operador recibe los materiales y valida tipo y kilos según su modalidad. En el piloto lo hace Recicla-Ya; EcoCupon registra los canjes asociados.</p></div>
              <div className="qa"><h3>¿Cómo evitan el fraude?</h3><p>Un canje por período por recompensa, límite total configurable y confirmación del comercio. La validación de la entrega se adapta a la trazabilidad de cada operador.</p></div>
              <div className="qa"><h3>¿Ya tienen clientes o resultados?</h3><p>No. Estamos abriendo el primer piloto. No presentamos convenios ni cifras que todavía no existen.</p></div>
              <div className="qa"><h3>¿Dónde opera?</h3><p>Piloto 2026 en la Región Metropolitana y regiones según demanda. Empezamos con una comuna a la vez.</p></div>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap">
          <div>
            <div className="brand" style={{ color: "var(--ink)", marginBottom: 10 }}><span className="dot" aria-hidden="true">♻</span> EcoCupon <span className="brand-sdr">SDR</span></div>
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
              <li><a href="https://www.ecocupon.cl" target="_blank" rel="noopener">ecocupon.cl</a></li>
              <li><a href="https://recicla-ya.cl" target="_blank" rel="noopener">recicla-ya.cl</a></li>
            </ul>
          </div>
        </div>
        <div className="wrap foot-bottom">
          <span>© 2026 EcoCupon SDR · Programa piloto</span>
          <a href="/cupones">¿Solo buscas cupones? Ve al producto de cupones →</a>
        </div>
      </footer>

      <a className="fab" href={WA_TEXT} target="_blank" rel="noopener" aria-label="Escríbenos por WhatsApp">
        <span className="fab-label">Escríbenos</span>
        <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="M16 3C8.8 3 3 8.8 3 16c0 2.3.6 4.4 1.6 6.3L3 29l6.9-1.6A13 13 0 0 0 16 29c7.2 0 13-5.8 13-13S23.2 3 16 3zm0 23.6c-2 0-3.9-.6-5.5-1.6l-.4-.2-4.1 1 1.1-4-.3-.4A10.5 10.5 0 0 1 5.4 16C5.4 10.1 10.1 5.4 16 5.4S26.6 10.1 26.6 16 21.9 26.6 16 26.6zm5.8-7.9c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.5-1.6-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.5c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5 0-.2-.7-1.7-.9-2.3-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.2.2 2 3.1 4.9 4.3.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.5-.1 1.9-.8 2.1-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.2-.6-.4z" /></svg>
      </a>
    </>
  )
}