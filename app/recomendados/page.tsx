import Image from "next/image"
import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { RECOMENDADOS, type Recomendado } from "@/lib/catalogo-afiliado"
import { pageMetadata } from "@/lib/seo"
import { SITE_URL } from "@/lib/site-url"

export const metadata = pageMetadata({
  title: "Recomendados",
  description:
    "Productos que usamos y recomendamos, con enlace directo a Mercado Libre. Enlaces de afiliado: Ecocupon.cl puede recibir una comisión y el precio que pagas es el mismo.",
  path: "/recomendados",
  image: {
    url: `${SITE_URL}/recomendados-og.png`,
    width: 1200,
    height: 630,
    alt: "Recomendados de Ecocupon.cl: productos que usamos, con enlace a Mercado Libre",
  },
})

const ORDEN = ["Energía", "Clima", "Audio", "Hogar", "Automotriz", "Vestuario"]
const ETIQUETA: Record<string, string> = { Hogar: "Hogar y vestuario", Vestuario: "Hogar y vestuario" }

const precio = new Intl.NumberFormat("es-CL", {
  style: "currency",
  currency: "CLP",
  maximumFractionDigits: 0,
})

function grupos(items: Recomendado[]) {
  const mapa = new Map<string, Recomendado[]>()
  for (const item of items) {
    const clave = ETIQUETA[item.categoria] ?? item.categoria
    mapa.set(clave, [...(mapa.get(clave) ?? []), item])
  }
  return [...mapa.entries()].sort(
    (a, b) => ORDEN.indexOf(a[0].split(" ")[0]) - ORDEN.indexOf(b[0].split(" ")[0]),
  )
}

export default function RecomendadosPage() {
  const secciones = grupos(RECOMENDADOS)

  return (
    <EcoPage>
      <EcoHeader />

      <main>
        <section className="eco-section" aria-labelledby="recomendados-title">
          <div className="eco-container">
            <div className="eco-headblock">
              <h1 id="recomendados-title" className="eco-h1">
                Recomendados
              </h1>
              <p className="eco-lead">
                Una selección breve de productos que usamos y volveríamos a comprar.
              </p>
              <p className="eco-small">
                Enlaces de afiliado: si compras desde acá, Ecocupon.cl puede recibir una comisión. El
                precio que pagas es el mismo.
              </p>
            </div>

            <div style={{ marginTop: "var(--space-xl)", display: "grid", gap: "var(--space-2xl)" }}>
              {secciones.map(([nombre, items]) => (
                <section key={nombre} className="eco-cat" aria-labelledby={`cat-${nombre}`}>
                  <div className="eco-cat__head">
                    <h2 id={`cat-${nombre}`} className="eco-cat__title">
                      {nombre}
                    </h2>
                    <span className="eco-cat__count">{items.length} productos</span>
                  </div>
                  <div className="eco-cat__grid">
                    {items.map((item) => (
                      <article key={item.imagen} className="eco-prod">
                        <a
                          className="eco-prod__link"
                          href={item.href}
                          target="_blank"
                          rel="sponsored noopener"
                        >
                          <span className="eco-prod__media">
                            <Image
                              src={item.imagen}
                              alt={item.nombre}
                              fill
                              sizes="(max-width: 640px) 45vw, (max-width: 960px) 30vw, 22vw"
                            />
                          </span>
                          <span className="eco-prod__body">
                            <span className="eco-prod__name">{item.nombre}</span>
                            <span className="eco-prod__price">{precio.format(item.precio)}</span>
                            <span className="eco-prod__cta">
                              Ver en Mercado Libre{" "}
                              <ArrowUpRight size={14} aria-hidden="true" style={{ display: "inline", verticalAlign: "-2px" }} />
                            </span>
                          </span>
                        </a>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>

            <div className="eco-cat__foot" style={{ marginTop: "var(--space-2xl)" }}>
              <p className="eco-small">
                Precios de referencia al 5 de diciembre de 2026. El precio y la disponibilidad los
                fija Mercado Libre al momento de la compra.
              </p>
              <p className="eco-small">
                ¿Tienes un comercio y quieres ofrecer tus propios beneficios?{" "}
                <Link href="/precios">Revisa los planes</Link> o{" "}
                <Link href="/recicla#piloto">solicita una propuesta</Link>.
              </p>
            </div>
          </div>
        </section>
      </main>

      <EcoFooter />
    </EcoPage>
  )
}