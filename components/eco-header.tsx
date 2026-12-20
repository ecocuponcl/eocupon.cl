import Link from "next/link"
import Image from "next/image"

/** Nav del landing: borde a borde, el wordmark y las dos acciones reales. */
export function EcoHeader({ accountMode = "default" }: { accountMode?: "default" | "member" | "hidden" } = {}) {
  return (
    <header className="eco-nav">
      <div className="eco-container eco-nav__inner">
        <Link href="/" className="eco-wordmark" aria-label="Ecocupon, ir al inicio">
          <span className="eco-wordmark__mark">
            <Image src="/ecocupon-app-icon.png" alt="" width={36} height={36} priority />
          </span>
          <span className="eco-wordmark__text">Ecocupon</span>
        </Link>

        <nav className="eco-nav__actions" aria-label="Cuenta">
          <Link href="/cuponera" className="eco-btn eco-btn--sm eco-btn--quiet">
            Cuponera
          </Link>
          {accountMode === "default" && (
            <>
              <Link href="/auth/login" className="eco-btn eco-btn--sm eco-btn--quiet">
                Iniciar sesión
              </Link>
              <Link href="/auth/registro" className="eco-btn eco-btn--sm eco-btn--primary">
                Comenzar gratis
              </Link>
            </>
          )}
          {accountMode === "member" && (
            <Link href="/dashboard/cuenta" className="eco-btn eco-btn--sm eco-btn--quiet">Mi cuenta</Link>
          )}
        </nav>
      </div>
    </header>
  )
}
