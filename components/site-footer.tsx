import Link from "next/link"
import Image from "next/image"

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-card py-8">
      <div className="container mx-auto px-4">
        <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
              <Image src="/icon.svg" alt="" width={32} height={32} />
            </div>
            <span className="font-semibold text-foreground">Ecocupon</span>
          </Link>
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-1 text-sm text-muted-foreground">
            <Link href="/precios" className="hover:text-foreground">Precios</Link>
            <Link href="/cuponera" className="hover:text-foreground">Cuponera</Link>
            <Link href="/condiciones" className="hover:text-foreground">Términos</Link>
            <Link href="/privacidad" className="hover:text-foreground">Privacidad</Link>
          </div>
          <p className="text-sm text-muted-foreground">
            &copy; {new Date().getFullYear()} Ecocupon
          </p>
        </div>
      </div>
    </footer>
  )
}
