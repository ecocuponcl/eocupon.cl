import type { Metadata } from "next"
import "./recicla.css"
import { LeadForm } from "./lead-form"
import { CitizenSignup } from "./citizen-signup"
import { ReciclaMotion } from "@/components/recicla-motion"

export const metadata: Metadata = {
  title: { absolute: "EcoCupon · Sistema de Devolución y Recompensa" },
  description:
    "EcoCupon es un Sistema de Devolución y Recompensa: conecta la entrega de materiales reciclables con cupones y beneficios, y mide el impacto para municipios, operadores, comercios y marcas.",
}

const WA = "https://wa.me/56979540471"
const WA_TEXT = `${WA}?text=${encodeURIComponent("Hola, quiero saber del programa EcoCupon SDR")}`

export default function ReciclaPage() {
  return (
    <>
      <header className="nav">
        <div className="wrap">
          <a className="brand" href="#top" aria-label="EcoCupon SDR, inicio">
            <span className="dot" aria-hidden="true">♻</span> EcoCupon&nbsp;<span className="brand-sdr">SDR</span>
          </a>
          <nav className="nav-links" aria-label="Secciones">
            <a href="#modelo">Modelo</a>
            <a href="#como">Cómo funciona</a>
            <a href="#para-quien">Para quién</a>
            <a href="#faq">Preguntas</a>
          </nav>
          <a className="btn btn--primary btn--sm" href="#piloto">Quiero el piloto</a>
        </div>
      </header>

      <main id="top">
        <ReciclaMotion />

        <section className="hero">
          <div className="wrap hero-grid">
            <div className="hero-copy">
              <span className="eyebrow">Sistema de Devolución y Recompensa · Piloto 2026</span>
              <h1>Cada devolución vuelve como recompensa.</h1>
              <p className="lede">EcoCupon es un Sistema de Devolución y Recompensa: conecta la recuperación de residuos con incentivos para las personas, beneficios para los comercios y resultados medibles para municipios y operadores.</p>
              <p className="lede lede-sub">En el piloto, Recicla-Ya opera la recepción y validación de los materiales; EcoCupon administra participantes, recompensas y el panel de indicadores.</p>
              <div className="hero-ctas">
                <a className="btn btn--primary" href="#piloto">Postular al piloto</a>
                <a className="btn btn--ghost" href={WA_TEXT} target="_blank" rel="noopener">Hablar por WhatsApp</a>
              </div>
              <p className="hero-note"><span className="pill">Etapa piloto</span> Sin app para el vecino · sin costo para el comercio · cupos 2026.</p>
            </div>

            <div className="hero-visual" aria-hidden="true">
              <div className="ticket-stage">
                <div className="ticket-2" />
                <div className="ticket float">
                  <div className="tick-top"><span>Recompensa del programa</span><span>EcoCupon SDR</span></div>
                  <div className="big">20%<small>en tu comercio de barrio</small></div>
                  <div className="qr">
                    <svg viewBox="0 0 29 29" width="100%" height="100%" role="presentation">
                      <rect width="29" height="29" fill="#FBF8EC" />
                      <g fill="#1a1f14">
                        <rect x="1" y="1" width="7" height="7" /><rect x="2.4" y="2.4" width="4.2" height="4.2" fill="#FBF8EC" /><rect x="3.6" y="3.6" width="1.8" height="1.8" />
                        <rect x="21" y="1" width="7" height="7" /><rect x="22.4" y="2.4" width="4.2" height="4.2" fill="#FBF8EC" /><rect x="23.6" y="3.6" width="1.8" height="1.8" />
                        <rect x="1" y="21" width="7" height="7" /><rect x="2.4" y="22.4" width="4.2" height="4.2" fill="#FBF8EC" /><rect x="3.6" y="23.6" width="1.8" height="1.8" />
                        <rect x="10" y="2" width="2" height="2" /><rect x="14" y="1" width="2" height="2" /><rect x="17" y="3" width="2" height="2" /><rect x="10" y="6" width="2" height="2" /><rect x="13" y="8" width="2" height="2" /><rect x="17" y="6" width="2" height="2" />
                        <rect x="2" y="11" width="2" height="2" /><rect x="6" y="10" width="2" height="2" /><rect x="9" y="12" width="2" height="2" /><rect x="13" y="11" width="3" height="3" /><rect x="18" y="12" width="2" height="2" /><rect x="22" y="10" width="2" height="2" /><rect x="26" y="11" width="2" height="2" />
                        <rect x="2" y="15" width="2" height="2" /><rect x="5" y="17" width="3" height="2" /><rect x="10" y="16" width="2" height="2" /><rect x="15" y="15" width="2" height="2" /><rect x="19" y="17" width="2" height="2" /><rect x="23" y="16" width="3" height="2" />
                        <rect x="11" y="21" width="2" height="2" /><rect x="14" y="23" width="3" height="2" /><rect x="18" y="21" width="2" height="2" /><rect x="22" y="22" width="2" height="2" /><rect x="26" y="20" width="2" height="2" /><rect x="10" y="26" width="2" height="2" /><rect x="14" y="27" width="2" height="2" /><rect x="18" y="25" width="2" height="2" /><rect x="23" y="26" width="2" height="2" />
                      </g>
                    </svg>
                  </div>
                  <div className="tick-bottom"><span className="code">RECICLA20</span><span>1 uso · 15 días</span></div>
                </div>
              </div>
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

        <section className="section" id="modelo">
          <div className="wrap">
            <div className="head">
              <span className="eyebrow">El modelo SDR</span>
              <h2>Residuos, incentivos y resultados en el mismo sistema.</h2>
              <p>Un Sistema de Devolución y Recompensa conecta a quienes reciclan con quienes reciben esos materiales y con quienes pueden premiarlo. EcoCupon administra ese circuito completo.</p>
            </div>
            <div className="sdr">
              <div className="sdr-actors">
                <div className="actor"><span className="who">Ciudadanos</span><h3>Devuelven materiales</h3><p>Entregan envases y reciclables en los puntos o campañas del programa.</p></div>
                <div className="actor"><span className="who">Operadores</span><h3>Reciben y gestionan</h3><p>Recepción, trazabilidad y validación según su propia infraestructura.</p></div>
                <div className="actor"><span className="who">Comercios</span><h3>Ofrecen recompensas</h3><p>Atraen clientes con beneficios canjeables en el barrio.</p></div>
                <div className="actor"><span className="who">Municipios</span><h3>Impulsan y financian</h3><p>Activan campañas y miden la participación en el territorio.</p></div>
              </div>
              <div className="sdr-core">
                <span className="eyebrow">Plataforma EcoCupon</span>
                <div className="sdr-flow"><span>Registro</span><span>Validación</span><span>Recompensas</span><span>Canjes</span><span>Indicadores</span></div>
              </div>
              <div className="sdr-impact">
                <b>Impacto ambiental, social y económico medible.</b>
                <span>Kilos recuperados, entregas validadas, recompensas canjeadas y comercio local activado.</span>
              </div>
            </div>
          </div>
        </section>

        <section className="section section--tight" id="como">
          <div className="wrap">
            <div className="head">
              <span className="eyebrow">Cómo funciona</span>
              <h2>Qué pasa en cada entrega.</h2>
              <p>Seis pasos, sin app para el vecino. Cada parte hace lo suyo y el resultado queda medido.</p>
            </div>
            <div className="steps steps--six">
              <div className="step"><span className="num">PASO 01</span><h3>Participación</h3><p>El vecino encuentra una campaña o un punto de recepción cerca de casa.</p><span className="who">Ciudadano</span></div>
              <div className="step"><span className="num">PASO 02</span><h3>Devolución</h3><p>Entrega sus materiales mediante el sistema que define el operador.</p><span className="who">Ciudadano</span></div>
              <div className="step"><span className="num">PASO 03</span><h3>Validación</h3><p>Se registra la entrega y se valida la participación del vecino.</p><span className="who">Operador aliado</span></div>
              <div className="step"><span className="num">PASO 04</span><h3>Recompensa</h3><p>Recibe puntos, saldo o cupones según las reglas de la campaña.</p><span className="who">EcoCupon</span></div>
              <div className="step"><span className="num">PASO 05</span><h3>Canje</h3><p>Usa el beneficio en un comercio aliado y el local confirma el canje.</p><span className="who">Comercio</span></div>
              <div className="step"><span className="num">PASO 06</span><h3>Medición</h3><p>Municipio, operador y patrocinador consultan los indicadores del período.</p><span className="who">Municipio / patrocinador</span></div>
            </div>
            <p className="steps-note">La validación se adapta a la infraestructura y trazabilidad de cada operador: no todas las entregas se validan igual. En el piloto, Recicla-Ya recibe los materiales y valida tipo y kilos.</p>
          </div>
        </section>

        <section className="section section--tight" id="para-quien">
          <div className="wrap">
            <div className="head">
              <span className="eyebrow">Para quién</span>
              <h2>Un sistema que le sirve a cada parte.</h2>
              <p>Cada actor entra con un motivo distinto; el programa se adapta a lo que necesita mostrar y lograr.</p>
            </div>
            <div className="aud-grid aud-grid--quad">
              <div className="aud aud--feat">
                <span className="tag">Municipios y operadores</span>
                <h3>Activa el reciclaje y muéstralo con datos.</h3>
                <p>Para municipios y operadores que necesitan participación visible y resultados verificables en el territorio.</p>
                <ul>
                  <li>Canjes y kilos verificados, por período</li>
                  <li>Comercio local activado, no solo puntos limpios</li>
                  <li>Reporte para rendición y comunicación</li>
                </ul>
                <a className="btn" href="#piloto">Postular mi comuna u operación</a>
              </div>
              <div className="aud">
                <span className="tag">Empresas y marcas</span>
                <h3>Propósito que se ve en la calle y se mide.</h3>
                <p>Para marcas que quieren financiar campañas de sostenibilidad con resultados verificables.</p>
                <ul>
                  <li>Activación territorial con comercios locales</li>
                  <li>Datos de participación y canjes para tu reporte</li>
                  <li>Contenido real, sin testimonios inventados</li>
                </ul>
                <a className="btn btn--primary" href="#piloto">Activar mi marca</a>
              </div>
              <div className="aud">
                <span className="tag">Comercios</span>
                <h3>Entra como punto de canje.</h3>
                <p>Atrae clientes del programa con una recompensa que tú defines. Sin costo por participar.</p>
                <ul>
                  <li>Beneficio canjeable en tu local</li>
                  <li>Canjes confirmados y visibles</li>
                  <li>Sin operar la logística del reciclaje</li>
                </ul>
                <a className="btn btn--primary" href="#piloto">Sumar mi comercio</a>
              </div>
              <div className="aud">
                <span className="tag">Ciudadanos</span>
                <h3>Convierte tus entregas en beneficios.</h3>
                <p>Para vecinos que ya reciclan o quieren empezar, sin descargar una app.</p>
                <ul>
                  <li>Recompensas por entregas validadas</li>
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
              <span className="eyebrow">Para quien financia</span>
              <h2>El número que importa: canjes confirmados. Y los kilos, verificados.</h2>
              <p>No vistas ni compartidos. Canjes confirmados por el comercio, atribuidos al programa, y kilos validados por el operador. Lo que un municipio puede rendir y una marca puede reportar.</p>
              <div className="chips">
                <span className="chip">Canjes por comercio</span><span className="chip">Kilos por material</span><span className="chip">Export CSV</span><span className="chip">Por período</span>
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
              <div className="split-row"><div className="k">Municipio / patrocinador</div><div className="v">Financia el programa, define territorio y materiales, y recibe el reporte.</div></div>
              <div className="split-row"><div className="k">Operador aliado</div><div className="v">Recibe los materiales y valida tipo y kilos de cada entrega. En el piloto, Recicla-Ya.</div></div>
              <div className="split-row"><div className="k">EcoCupon</div><div className="v">Administra participantes, comercios, recompensas, canjes y el panel de indicadores.</div></div>
              <div className="split-row"><div className="k">Comercio local</div><div className="v">Entrega la recompensa y confirma el canje. No paga por participar.</div></div>
            </div>
          </div>
        </section>

        <section className="section section--tight" id="ingresos">
          <div className="wrap">
            <div className="head">
              <span className="eyebrow">Cómo se sostiene</span>
              <h2>El programa se financia con participación, no con publicidad suelta.</h2>
              <p>Cuatro líneas de ingreso sostienen la plataforma. Ninguna depende de vender impresiones: todas financian la actividad que genera valor.</p>
            </div>
            <div className="rev-grid">
              <div className="rev"><span className="num">01</span><h3>Licencia SaaS</h3><p>Municipios y operadores pagan por usar la plataforma, administrar campañas y consultar indicadores.</p><span className="rev-tag">Recurrente</span></div>
              <div className="rev"><span className="num">02</span><h3>Patrocinios</h3><p>Empresas financian campañas, recompensas y participación ciudadana.</p><span className="rev-tag">Campañas</span></div>
              <div className="rev"><span className="num">03</span><h3>Publicidad comercial</h3><p>Comercios pagan por posicionamiento, visibilidad y acceso a campañas de beneficios.</p><span className="rev-tag">Comercios</span></div>
              <div className="rev"><span className="num">04</span><h3>Servicios tecnológicos</h3><p>Integraciones, APIs, reportes, automatizaciones y conexión con operadores.</p><span className="rev-tag">Proyectos</span></div>
            </div>

            <div className="split" style={{ marginTop: "clamp(28px,4vw,44px)" }}>
              <div className="head" style={{ marginBottom: 0 }}>
                <span className="eyebrow">Formatos de patrocinio</span>
                <h2>Quién puede financiar una campaña.</h2>
                <p>Cada formato asigna un rol claro al patrocinador y deja el resultado medible.</p>
              </div>
              <div className="split-table">
                <div className="split-row"><div className="k">Campaña SDR</div><div className="v">Grandes empresas patrocinan un programa completo de devolución y recompensa.</div></div>
                <div className="split-row"><div className="k">Recompensas</div><div className="v">Marcas y fabricantes financian el catálogo de beneficios que reciben los participantes.</div></div>
                <div className="split-row"><div className="k">Comercio destacado</div><div className="v">Comercios pagan por posicionamiento dentro del catálogo y las campañas.</div></div>
                <div className="split-row"><div className="k">Campaña territorial</div><div className="v">Municipios financian campañas acotadas a una comuna o zona.</div></div>
                <div className="split-row"><div className="k">Recuperación</div><div className="v">Operadores y productores financian la recuperación de un material específico.</div></div>
                <div className="split-row"><div className="k">Difusión</div><div className="v">Fundaciones y organizaciones difunden iniciativas ambientales dentro del medio.</div></div>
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
              <p>El sitio también será el lugar donde se explica y se activa el SDR. Estas son las secciones que lo ordenan:</p>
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
                <h2>90 días para probar el SDR en una comuna.</h2>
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
                <a className="btn" href="#piloto">Postular al piloto</a>
              </div>
            </div>
          </div>
        </section>

        <section className="section pilot" id="piloto">
          <div className="wrap pilot-grid">
            <div className="pilot-copy">
              <span className="eyebrow">Postulación al piloto</span>
              <h2>Cuéntanos tu comuna, tu operación o tu marca.</h2>
              <p>Déjanos tus datos y te contactamos para definir alcance, comercios y fechas. Si prefieres, escríbenos directo por WhatsApp.</p>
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
              <div className="qa"><h3>¿Qué es un SDR?</h3><p>Un Sistema de Devolución y Recompensa: la persona entrega materiales reciclables, la entrega se valida y recibe un beneficio por participar. EcoCupon administra ese circuito y lo mide.</p></div>
              <div className="qa"><h3>¿Cuánto paga el comercio?</h3><p>Nada dentro del programa. El descuento es su aporte; la plataforma la financia el municipio, la marca o la empresa.</p></div>
              <div className="qa"><h3>¿El vecino descarga una app?</h3><p>No. Usa un link o un QR y recibe la recompensa en el navegador del celular.</p></div>
              <div className="qa"><h3>¿Quién verifica los kilos?</h3><p>El operador aliado recibe los materiales y valida tipo y kilos. En el piloto lo hace Recicla-Ya; EcoCupon registra los canjes asociados.</p></div>
              <div className="qa"><h3>¿Cómo evitan el fraude?</h3><p>Un canje por período por recompensa, límite total configurable y confirmación del comercio. La validación de la entrega se adapta a la trazabilidad de cada operador.</p></div>
              <div className="qa"><h3>¿Ya tienen clientes o resultados?</h3><p>No. Estamos abriendo el primer piloto. No presentamos convenios ni cifras que todavía no existen.</p></div>
              <div className="qa"><h3>¿Cómo gana dinero EcoCupon?</h3><p>Con cuatro líneas: licencia SaaS para municipios y operadores, patrocinios de campañas, publicidad comercial de comercios y servicios tecnológicos.</p></div>
              <div className="qa"><h3>¿Dónde opera?</h3><p>Piloto 2026 en la Región Metropolitana y regiones según demanda. Empezamos con una comuna a la vez.</p></div>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap">
          <div>
            <div className="brand" style={{ color: "var(--ink)", marginBottom: 10 }}><span className="dot" aria-hidden="true">♻</span> EcoCupon <span className="brand-sdr">SDR</span></div>
            <p>Sistema de Devolución y Recompensa para comunas, operadores y marcas. En el piloto, con Recicla-Ya como operador aliado.</p>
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