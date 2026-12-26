import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"

export default function NotFound() {
  return (
    <EcoPage>
      <EcoHeader />
      <main className="eco-section">
        <div className="eco-container">
          <div className="eco-headblock">
            <p className="eco-kicker">404</p>
            <h1 className="eco-h1">Esta página no existe</h1>
            <p className="eco-lead">
              El enlace puede estar vencido o el cupón ya no está publicado.
            </p>
            <div className="eco-actions">
              <Link className="eco-btn eco-btn--primary" href="/cuponera">
                Ver promociones vigentes
              </Link>
              <Link className="eco-btn" href="/">
                Volver al inicio
              </Link>
            </div>
          </div>
        </div>
      </main>
      <EcoFooter />
    </EcoPage>
  )
}
