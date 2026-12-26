import Image from "next/image"
import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { pageMetadata } from "@/lib/seo"
import styles from "../commerce.module.css"

export const metadata = pageMetadata({ title: "Creative · Publicidad para tus promociones", description: "EcoCupon Creative combina la foto de tu producto o servicio con los datos de tu cupón en formatos 1:1, 4:5 y 9:16.", path: "/creative" })

const demoFormats = [
  { name: "Cuadrado", ratio: "1:1", path: "square", height: 1080 },
  { name: "Publicación", ratio: "4:5", path: "feed", height: 1350 },
  { name: "Historia", ratio: "9:16", path: "story", height: 1920 },
] as const

export default function ProductPage() {
  return <EcoPage>
    <EcoHeader/>
    <main className={"eco-container "+styles.main}>
      <section className={styles.detail}>
        <p className={styles.kicker}>Creative · Publicidad para tus promociones</p>
        <h1>Una foto, tres formatos para tu promoción.</h1>
        <p>El piloto de Ecocupon Creative combina la foto de tu producto con los datos de tu cupón en formatos 1:1, 4:5 y 9:16.</p>
        <p>Desde el cupón en tu panel, revisa la composición, el QR y los datos de la oferta, y descarga la publicidad. La generación de fondos con IA está sujeta a disponibilidad, plan y saldo. Comparte la imagen junto con el enlace del cupón.</p>
        <div className={styles.actions}>
          <Link className="eco-btn eco-btn--primary" href="/auth/login">Entrar a mi panel</Link>
          <Link href="/auth/registro">Crear mi cuenta →</Link>
        </div>
      </section>
      <section className="mx-auto mt-9 max-w-5xl pb-8" aria-labelledby="creative-demo">
        <h2 id="creative-demo" className="text-2xl font-semibold">Así se ven los tres formatos</h2>
        <p className="mt-2 mb-5 max-w-2xl">
          Ejemplo creado con el modo demo de Creative. La promoción es ficticia y no tiene un QR activo.
        </p>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          {demoFormats.map(({ name, ratio, path, height }) => {
            const src = `/creative/demo-${path}.webp`
            return <figure key={path} className="m-0 flex flex-col overflow-hidden rounded-2xl border border-current/20">
              <figcaption className="p-3 text-sm font-semibold">{name} · {ratio}</figcaption>
              <a href={src} className="block p-2" aria-label={`Abrir ejemplo ${name.toLowerCase()} ${ratio} en tamaño completo`}>
                <Image src={src} alt={`Cupón de muestra de café para llevar con 20% de descuento, en formato ${ratio}`}
                  width={1080} height={height} sizes="(max-width: 639px) 92vw, (max-width: 1050px) 30vw, 320px"
                  className="h-auto w-full rounded-lg" unoptimized />
              </a>
            </figure>
          })}
        </div>
      </section>
    </main>
    <EcoFooter/>
  </EcoPage>
}
