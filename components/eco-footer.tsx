import Link from "next/link"
import Image from "next/image"

/** Colophon del landing: el wordmark, los enlaces reales, el crédito de las fotos. */
export function EcoFooter({ hideLogin = false }: { hideLogin?: boolean } = {}) {
  return (
    <footer className="eco-footer">
      <div className="eco-container eco-footer__grid">
        <div className="eco-footer__row">
          <Link href="/" className="eco-wordmark" aria-label="Ecocupon, ir al inicio">
            <span className="eco-wordmark__mark">
              <Image src="/ecocupon-app-icon.png" alt="" width={36} height={36} />
            </span>
            <span className="eco-wordmark__text">Ecocupon</span>
          </Link>

          <nav className="eco-footer__links" aria-label="Pie de página">
            <Link href="/stickers">Stickers QR</Link>
            <Link href="/creative">Creative · Piloto</Link>
            <Link href="/integraciones">Integraciones</Link>
            <Link href="/reciclaje">Reciclaje SDR</Link>
            <Link href="/precios">Precios</Link>
            <Link href="/cuponera">Cuponera</Link>
            <Link href="/recomendados">Recomendados</Link>
            <Link href="/contacto">Contacto</Link>
            <Link href="/condiciones">Términos</Link>
            <Link href="/privacidad">Privacidad</Link>
            {!hideLogin && <Link href="/auth/login">Iniciar sesión</Link>}
            <a href="https://wa.me/56979540471?text=Hola,%20tengo%20una%20duda%20sobre%20Ecocupon">
              Soporte por WhatsApp
            </a>
          </nav>

          <p className="eco-small">&copy; {new Date().getFullYear()} Ecocupon</p>
        </div>

        <p className="eco-credits" data-credits>
          Fotografías:{" "}
          <a href="https://commons.wikimedia.org/wiki/File:Matin_ensoleill%C3%A9_au_march%C3%A9_de_la_Terrasse.jpg">
            Touam (Hervé Agnoux)
          </a>{" "}
          (CC BY-SA 4.0, Wikimedia Commons)
        </p>
      </div>
    </footer>
  )
}
