import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { JsonLd } from "@/components/json-ld"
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
    "Planes de Ecocupon para comercios: Instagram, Jumpseller y Agencia, con cupones y publicación social incluida.",
  path: "/precios",
})

const plans = [
  {
    name: "Instagram",
    description: "Crea promociones y publícalas en redes",
    price: "$9.000",
    suffix: "/mes + IVA",
    note: "7 días de prueba al registrarte, sin tarjeta",
    features: [
      "Creación de contenido promocional",
      "Piezas gráficas y cupones con QR",
      "Enlaces compartibles por WhatsApp",
      "Publicación social con Publora",
      "Estado de cada publicación",
      "Acceso con asistentes externos (MCP)",
    ],
    cta: "Suscribirme",
    href: "/dashboard/cuenta",
    external: false,
    featured: true,
  },
  {
    name: "Jumpseller",
    description: "Tu ecommerce conectado a la promoción",
    price: "$29.900",
    suffix: "/mes + IVA",
    note: "",
    features: [
      "Todo lo del plan Instagram",
      "Conexión con Jumpseller",
      "Catálogo sincronizado",
      "Cupones asociados a productos",
      "Piezas gráficas con foto del catálogo",
      "Publicación con Publora incluida",
      "Seguimiento de publicaciones",
    ],
    cta: "Suscribirme",
    href: "/dashboard/cuenta",
    external: false,
    featured: false,
  },
  {
    name: "Agencia",
    description: "Gestión promocional para varios comercios",
    price: "$59.900",
    suffix: "/mes + IVA",
    note: "Disponibilidad sujeta a habilitación del panel multicomercio.",
    features: [
      "Todo lo del plan Jumpseller",
      "Panel para administrar comercios",
      "Publicaciones por comercio",
      "Separación de datos y permisos",
      "Catálogo y piezas gráficas por comercio",
      "Acompañamiento personalizado",
    ],
    cta: "Consultar disponibilidad",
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
    a: "No. Al registrarte tienes días de prueba del plan Instagram sin tarjeta.",
  },
]

export default function PreciosPage() {
  const trialEnabled = Boolean(trialCampaignLimit()) && !trialPilotRestricted()
  const visibleFaq = trialEnabled ? faq.map((item) =>
    item.q === "¿Necesito tarjeta para la prueba?"
      ? { ...item, a: "No. Valida tu correo y recibe un cupón para probar Instagram o Jumpseller. No hay cobro ni renovación automática." }
      : item
  ) : faq
  return (
    <EcoPage>
      <JsonLd data={softwareApplicationJsonLd()} />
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
                Elige el plan para tu negocio. Todos incluyen cupones con imagen, código y QR.
              </p>
            </div>

            <div className="eco-plans" style={{ marginTop: "var(--space-2xl)" }}>
              {plans.map((plan) => (
                <div
                  key={plan.name}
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
                    {trialEnabled && (plan.name === "Instagram" || plan.name === "Jumpseller") && (
                      <>
                        <Link
                          href={trialPath(null, plan.name === "Instagram" ? "pro" : "business")}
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

            <div className="eco-headblock" style={{ marginTop: "var(--space-2xl)" }}>
              <h2 className="eco-h2">Uso con asistentes externos</h2>
              <p className="eco-lead">
                Los planes pagados incluyen acceso al servidor MCP de Ecocupon para operar tu cuenta
                desde clientes compatibles como Claude Code y Codex CLI: consultar cupones, crear
                promociones y preparar piezas gráficas. El complemento oficial de ChatGPT está en
                preparación y no se ofrece como capacidad contratada.
              </p>
              <p className="eco-plan__note">
                La composición automática de piezas no consume IA. Puedes usar tus propias herramientas
                para crear o importar imágenes; sus posibles costos son independientes del plan.
                La generación de imágenes con IA dentro de Ecocupon se habilitará por separado
                cuando esté validada. La generación de video no se ofrece por ahora.
              </p>
              <p className="eco-plan__note">
                Si vendes en Mercado Libre, Falabella, Google u otros canales, también puedes
                preparar una promoción manual con los datos y la imagen que aportes.
                La sincronización directa de catálogo incluida corresponde a Jumpseller.
              </p>
            </div>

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