"use client"

import { useState } from "react"
import Image from "next/image"

const examples = [
  { label: "Cupón QR", src: "/producto/cupon-verano20.png", width: 800, height: 600, shape: "wide", alt: "Ejemplo de cupón digital con 20% de descuento, código y QR", caption: "Cupón digital · Ejemplo ilustrativo, no es una oferta vigente." },
  { label: "Feed", src: "/creative/demo-feed.webp", width: 1080, height: 1350, shape: "tall", alt: "Borrador de una publicidad para el feed de una cafetería", caption: "Publicidad para feed · Borrador de ejemplo." },
  { label: "Historia", src: "/creative/demo-story.webp", width: 1080, height: 1920, shape: "tall", alt: "Borrador vertical de publicidad para historias", caption: "Publicidad vertical · Borrador de ejemplo." },
  { label: "Código", src: "/producto/cupon-tarde15.png", width: 800, height: 600, shape: "wide", alt: "Ejemplo de cupón con código de descuento", caption: "Código y QR · Ejemplo ilustrativo." },
] as const

export function PromotionGallery() {
  const [selected, setSelected] = useState(0)
  const example = examples[selected]
  return (
    <div className="showcase" aria-label="Galería de piezas de ejemplo">
      <div className="stage">
        <Image src={example.src} width={example.width} height={example.height} className={example.shape} alt={example.alt} unoptimized loading="eager" />
      </div>
      <p className="stage-note" aria-live="polite">{example.caption}</p>
      <div className="gallery" aria-label="Selecciona una pieza">
        {examples.map((item, index) => (
          <button key={item.label} type="button" onClick={() => setSelected(index)} aria-pressed={selected === index}>
            <Image src={item.src} width={item.width} height={item.height} alt="" unoptimized />
            {item.label}
          </button>
        ))}
      </div>
    </div>
  )
}
