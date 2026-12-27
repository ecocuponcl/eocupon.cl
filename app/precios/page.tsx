import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { JsonLd } from "@/components/json-ld"
import { FLOW_PLANS } from "@/lib/flow"
import { trialCampaignLimit, trialPilotRestricted } from "@/lib/trial/config"
import { trialPath } from "@/lib/trial/navigation"
import {
  breadcrumbJsonLd,
  faqJsonLd,
  pageMetadata,
  softwareApplicationJsonLd,
} from "@/lib/seo"

export const metadata = pageMetadata({
  title: "Planes y precios",
  description:
    "Planes de EcoCupon.cl para comercios y agencias: promociones, publicidad con QR, catálogos conectados y acceso mediante asistentes.",
  path: "/precios",
})

const formatClp = (amount: number) => "$" + amount.toLocaleString("es-CL")

const plans = [
  {
    key: "pro",
    name: "Emprendedor",
    description: "Para personas y pequeños negocios, con o sin Instagram",
    price: formatClp(FLOW_PLANS.pro.mensual!.amount),
    suffix: "/mes",
    note: "Prueba inicial de 7 días sin tarjeta, sin renovación automática.",
    features: [
      "50 promociones al mes",
      "Con o sin Instagram: usa tu propia imagen o la de tu asistente",
      "Piezas gráficas y cupones con QR",
      "Diseña en Canva con tu cuenta e importa la imagen",
      "Enlaces compartibles por WhatsApp",
      "Descarga de publicidad para compartir en redes",
      "Visualizaciones y canjes registrados",
      "Acceso con asistentes externos (MCP)",
    ],
    cta: "Suscribirme",
    href: "/dashboard/cuenta",
    external: false,
    featured: true,
  },
  {
    key: "business",
    name: "Ecommerce",
    description: "Para comercios que venden con tienda online o marketplace",
    price: formatClp(FLOW_PLANS.business.mensual!.amount),
    suffix: "/mes",
    note: "",
    features: [
      "Todo lo de Emprendedor",
      "Conexión directa con Jumpseller",
      "Catálogo sincronizado",
      "Cupones asociados a productos",
      "Piezas gráficas con foto del catálogo",
      "Canva: prepara publicidad con imágenes de tus productos",
      "Difusión manual con imagen y enlace",
      "Seguimiento de visitas y canjes",
    ],
    cta: "Suscribirme",
    href: "/dashboard/cuenta",
    external: false,
    featured: false,
  },
  {
    key: "agencia",
    name: "Agencia",
    description: "Marketing asistido por IA para agencias y varios comercios",
    price: "$59.900",
    suffix: "/mes (referencia)",
    note: "Referencia sin contratación automática. Capacidad multicomercio y condiciones de reventa pendientes de certificación.",
    features: [
      "Base promocional del plan Ecommerce",
      "Objetivo del piloto: hasta 10 comercios con permisos separados",
      "En preparación: coordinación de asistentes y conectores MCP",
      "En preparación: análisis de visibilidad y oportunidades",
      "En preparación: informes comerciales por cliente",
    ],
    cta: "Consultar piloto Agencia",
    href: "https://wa.me/56979540471?text=Hola,%20me%20interesa%20el%20plan%20Agencia%20de%20Ecocupon",
    external: true,
    featured: false,
  },
]

const faq = [
  {
    q: "¿Puedo cambiar o cancelar mi plan?",
    a: "Sí. El cambio o la cancelación se gestiona por WhatsApp y aplica al periodo siguiente; no pierdes lo que ya pagaste.",
  },
  {
    q: "¿Qué métodos de pago aceptan?",
    a: "Tarjetas de crédito y débito a través de Flow, con cobro automático cada mes. La boleta sale con el RUT de tu comercio.",
  },
  {
    q: "¿Hay garantía de devolución?",
    a: "Sí: 30 días de garantía si el servicio no te sirve.",
  },
  {
    q: "¿Necesito tarjeta para la prueba?",
    a: "No. Al registrarte tienes 7 días de prueba de Emprendedor sin tarjeta ni renovación automática.",
  },
]

export default function PreciosPage() {
  const trialEnabled = Boolean(trialCampaignLimit()) && !trialPilotRestricted()
  const visibleFaq = trialEnabled ? faq.map((item) =>
    item.q === "¿Necesito tarjeta para la prueba?"
      ? { ...item, a: "No. Valida tu correo y recibe un cupón para probar Emprendedor o Ecommerce. No hay cobro ni renovación automática." }
      : item
  ) : faq
  return (
    <EcoPage>
      <JsonLd data={softwareApplicationJsonLd({ instagram: FLOW_PLANS.pro.mensual!.amount, jumpseller: FLOW_PLANS.business.mensual!.amount })} />
      <JsonLd data={faqJsonLd(visibleFaq)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Inicio", path: "/" },
          { name: "Precios", path: "/precios" },
        ])}
      />
      <EcoHeader />

      <main>
        <section className={trialEnabled ? "eco-section eco-pricing-offer" : "eco-section"} aria-labelledby="precios-title">
          <div className="eco-container">
            <div className="eco-headblock eco-pricing-hero">
              <h1 id="precios-title" className="eco-h1">
                Planes y precios
              </h1>
              <p className="eco-lead">
                Empieza con Emprendedor aunque no tengas tienda. Si ya vendes online, elige Ecommerce. Agencia está en preparación.
              </p>
            </div>

            <div className="eco-plans" style={{ marginTop: "var(--space-2xl)" }}>
              {plans.map((plan) => (
                <div
                  key={plan.key}
                  className={plan.featured ? "eco-plan eco-plan--featured" : "eco-plan"}
                >
                  <div className="eco-plan__head">
                    <h2 className="eco-plan__name">{plan.name}</h2>
                    {plan.featured ? <span className="eco-plan__tag">Más popular</span> : null}
                  </div>
                  <p className="eco-plan__for">{plan.description}</p>
                  <div>
                    <p className="eco-plan__price">
                      {plan.price}
                      <small> {plan.suffix}</small>
                    </p>
                    {plan.note ? <p className="eco-plan__note">{plan.note}</p> : null}
                  </div>
                  <ul className="eco-plan__list">
                    {plan.features.map((feature) => (
                      <li key={feature}>{feature}</li>
                    ))}
                  </ul>
                  <div className="eco-plan__action gap-2">
                    {trialEnabled && (plan.key === "pro" || plan.key === "business") && (
                      <>
                        <Link
                          href={trialPath(null, plan.key === "pro" ? "pro" : "business")}
                          className="eco-btn eco-trial-cta"
                        >
                          Probar {plan.name} sin tarjeta
                        </Link>
                        <p className="eco-plan__note">
                          Valida tu correo y recibe el cupón para activar la prueba.
                        </p>
                      </>
                    )}
                    <Link
                      href={plan.href}
                      className={plan.featured && !trialEnabled ? "eco-btn eco-btn--primary" : "eco-btn"}
                      target={plan.external ? "_blank" : undefined}
                      rel={plan.external ? "noopener noreferrer" : undefined}
                    >
                      {plan.cta}
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            <p className="eco-plan__note" style={{ marginTop: "var(--space-lg)" }}>Los importes de Emprendedor y Ecommerce corresponden a la configuración de suscripción mensual. Confirma el total y su tratamiento tributario antes de contratar. Agencia es una referencia comercial sin cobro automático habilitado.</p>

            <div className="eco-headblock" style={{ marginTop: "var(--space-2xl)" }}>
              <h2 className="eco-h2">Uso con asistentes externos</h2>
              <p className="eco-lead">
                Los planes pagados incluyen acceso al servidor MCP comercial para consultar tu cuenta,
                catálogo autorizado y promociones desde clientes compatibles como Claude Code y Codex CLI.
                Creative se usa desde el panel hasta certificar sus herramientas remotas.
                El complemento de ChatGPT está en preparación; su disponibilidad en el directorio no está confirmada.
              </p>
              <p className="eco-plan__note">
                La composición automática de piezas no consume IA. Puedes usar tus propias herramientas
                para crear o importar imágenes, incluido Canva con tu propia cuenta. Sus posibles costos son independientes del plan; Canva Pro no está incluido.
                La generación de imágenes con IA está sujeta a disponibilidad, plan y saldo.
                La publicación automatizada requiere certificación separada. Video publicitario: beta interna, aún no disponible. Anunciaremos su lanzamiento si supera las pruebas.
              </p>
              <p className="eco-plan__note">
                Si vendes en Mercado Libre, Falabella, Google u otros canales, también puedes
                preparar una promoción manual con los datos y la imagen que aportes.
                La sincronización directa de catálogo incluida corresponde a Jumpseller.
              </p>
            </div>

            <section id="agencia" className="eco-headblock" style={{ marginTop: "var(--space-2xl)" }} aria-labelledby="agencia-title">
              <h2 id="agencia-title" className="eco-h2">Agencia: de la investigación a los resultados</h2>
              <p className="eco-lead">Nuestra próxima etapa para agencias y profesionales de marketing: preparar campañas para distintos comercios y coordinar herramientas externas desde un asistente autorizado.</p>
              <ul className="eco-plan__list">
                <li>Investigar mercados y oportunidades mediante herramientas de búsqueda.</li>
                <li>Analizar visibilidad de sitios y contenidos con Google Search Console.</li>
                <li>Consultar tráfico y conversiones configuradas con Google Analytics.</li>
                <li>Relacionar estos indicadores con las promociones y canjes de cada comercio.</li>
              </ul>
              <p className="eco-plan__note">Modelo propuesto: SaaS gestionado para agencias, con facturación anual opcional y soporte acordado. Marca blanca y despliegue propio se evalúan como servicios adicionales, no incluidos. Hoja de ruta, no prestación contratada: los conectores externos requieren autorización y compatibilidad propias; pueden tener costos independientes. No incluye todavía un panel multiempresa certificado ni informes automáticos. Las métricas de visitas y canjes no equivalen a ventas confirmadas.</p>
              <div><Link className="eco-btn" href="/integraciones#agencia">Conocer el recorrido de Agencia →</Link></div>
            </section>

            <div className="eco-headblock" style={{ marginTop: "var(--space-2xl)" }}>
              <h2 className="eco-h2">¿Eres municipio, operador, marca o empresa?</h2>
              <p className="eco-lead">
                Los planes de arriba son para comercios. El programa Ecocupon SDR —devolución de
                materiales y recompensas— se cotiza según el alcance de la campaña.
              </p>
              <div>
                <Link href="/recicla#piloto" className="eco-btn">
                  Ver el programa SDR
                </Link>
              </div>
            </div>

            <div className="eco-faq">
              <h2 className="eco-faq__title">Preguntas frecuentes</h2>
              <div className="eco-faq__list">
                {visibleFaq.map((item) => (
                  <details key={item.q} className="eco-faq__item">
                    <summary>{item.q}</summary>
                    <p>{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <EcoFooter />
    </EcoPage>
  )
}