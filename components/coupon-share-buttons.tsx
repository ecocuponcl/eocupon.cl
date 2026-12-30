"use client"

import { useId, useRef, useState, useSyncExternalStore } from "react"
import { MessageCircle, Copy, Check, Share2, Download, X } from "lucide-react"
import { type CouponLayout, useCouponFormat } from "@/components/coupon-format"

interface CouponShareButtonsProps {
  couponId: string
  url: string
  title: string
  code: string
  discount: number
  images: Record<CouponLayout, string>
}

export function CouponShareButtons({ couponId, url, title, code, discount, images }: CouponShareButtonsProps) {
  const { layout } = useCouponFormat()
  const menu = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const [copied, setCopied] = useState(false)
  const [notice, setNotice] = useState("")
  const [copyFallback, setCopyFallback] = useState(false)
  const canNativeShare = useSyncExternalStore(
    () => () => {},
    () => typeof navigator !== "undefined" && typeof navigator.share === "function",
    () => false,
  )
  const shareText = `${title} - ${discount}% de descuento con el código ${code}`
  const whatsappLink = new URL(url)
  whatsappLink.searchParams.set("canal", "whatsapp")
  const whatsapp = "https://wa.me/?text=" + encodeURIComponent(shareText + ". Ver cupón: " + whatsappLink)

  function track() {
    void fetch("/api/track", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coupon_id: couponId, event: "share" }),
    }).catch(() => {})
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setCopyFallback(false)
      track()
    } catch {
      setCopyFallback(true)
      setNotice("Selecciona y copia el enlace manualmente.")
    }
  }

  async function nativeShare() {
    try {
      // Must start synchronously in the click, without an image fetch first.
      await navigator.share({ title, text: shareText, url })
      track()
      menu.current?.close()
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) {
        setNotice("El dispositivo no pudo compartir. Usa las otras opciones del menú.")
      }
    }
  }

  async function download() {
    try {
      const response = await fetch(images[layout])
      if (!response.ok) throw new Error("download")
      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = objectUrl
      a.download = `cupon-${code}-${layout}.png`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000)
      setNotice("Imagen descargada. Puedes adjuntarla al mensaje.")
    } catch {
      setNotice("No se pudo descargar. Vuelve a intentarlo.")
    }
  }

  return (
    <div className="eco-share">
      <button type="button" className="eco-btn eco-btn--primary" onClick={() => {
        setCopied(false); setNotice(""); setCopyFallback(false); menu.current?.showModal()
      }}>
        <Share2 size={18} aria-hidden="true" /> Compartir
      </button>
      <dialog ref={menu} className="eco-dialog" aria-labelledby={heading}>
        <div className="eco-dialog__head">
          <h2 className="eco-dialog__title" id={heading}>Compartir cupón</h2>
          <button type="button" className="eco-dialog__close" aria-label="Cerrar" onClick={() => menu.current?.close()}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="eco-share__grid">
          <a className="eco-btn eco-btn--primary eco-btn--sm" href={whatsapp} target="_blank" rel="noopener noreferrer" onClick={track}>
            <MessageCircle size={18} aria-hidden="true" /> WhatsApp
          </a>
          <button type="button" className="eco-btn eco-btn--sm" onClick={copy}>
            {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />} {copied ? "Copiado" : "Copiar enlace"}
          </button>
          <button type="button" className="eco-btn eco-btn--sm" onClick={download}>
            <Download size={18} aria-hidden="true" /> Descargar imagen
          </button>
          {canNativeShare && <button type="button" className="eco-btn eco-btn--sm" onClick={nativeShare}>
            <Share2 size={18} aria-hidden="true" /> Compartir desde dispositivo
          </button>}
        </div>
        {notice && <p role="status" className="eco-share__note">{notice}</p>}
        {copyFallback && <input aria-label="Enlace del cupón" className="w-full rounded border p-2 text-sm" readOnly value={url} onFocus={e => e.currentTarget.select()} />}
      </dialog>
    </div>
  )
}
