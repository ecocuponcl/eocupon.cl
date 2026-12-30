"use client"

import { useEffect, useId, useState } from "react"
import { Copy, Download, Instagram, Link2, Mail, MessageCircle, Share2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import {
  type CouponSharingData, openCouponFileShare, prepareCouponPng, supportsCouponFileShare,
} from "@/lib/coupon-sharing"

interface Props {
  data: CouponSharingData
  couponId: string
  /** Generada image URL para preview de Instagram. */
  imageUrl?: string | null
  /** Label de la cuenta Instagram conectada. Null = no conectada o sin plan. */
  instagramLabel?: string | null
  storeDiscountPending?: boolean
}

export function DashboardCouponShare({ data, couponId, imageUrl, instagramLabel, storeDiscountPending = false }: Props) {
  const [open, setOpen] = useState(false)
  const [image, setImage] = useState<File | null>(null)
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading")
  const [sharing, setSharing] = useState(false)
  const [notice, setNotice] = useState("")
  const [copied, setCopied] = useState(false)
  const [emailInput, setEmailInput] = useState("")
  const [emailBusy, setEmailBusy] = useState(false)
  const [emailNotice, setEmailNotice] = useState("")
  const [igBusy, setIgBusy] = useState(false)
  const [igDone, setIgDone] = useState(false)
  const [igNotice, setIgNotice] = useState("")
  const { imagePath, fileName, url, whatsappUrl } = data
  const emailId = useId()
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)



  function onOpenChange(next: boolean) {
    if (next) {
      setImage(null); setPreviewUrl(null); setStatus("loading"); setNotice("")
      setCopied(false); setEmailInput(""); setEmailNotice(""); setEmailBusy(false)
      setIgDone(false); setIgNotice(""); setIgBusy(false)
    }
    setOpen(next)
  }

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    let objectUrl: string | null = null
    void prepareCouponPng({ imagePath, fileName }, controller.signal).then(file => {
      if (!controller.signal.aborted) {
        objectUrl = file ? URL.createObjectURL(file) : null
        setPreviewUrl(objectUrl)
        setImage(file)
        setStatus(file ? "ready" : "failed")
      }
    })
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [open, imagePath, fileName])

  const canShare = image !== null && typeof navigator !== "undefined" && supportsCouponFileShare(navigator, image)

  async function share() {
    if (!image) return
    setSharing(true); setNotice("")
    const result = await openCouponFileShare(navigator, image, data)
    setSharing(false)
    if (result === "opened") setOpen(false)
    if (result === "unavailable") setNotice("No se pudo adjuntar desde este navegador. Descarga el PNG o envía el enlace.")
  }

  function download() {
    if (!image) return
    const blobUrl = URL.createObjectURL(image)
    const anchor = document.createElement("a")
    anchor.href = blobUrl; anchor.download = image.name
    document.body.appendChild(anchor); anchor.click(); anchor.remove()
    setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000)
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      setNotice(url)
    }
  }

  async function sendEmail(e: React.FormEvent) {
    e.preventDefault()
    if (!emailInput.trim()) return
    setEmailBusy(true); setEmailNotice("")
    try {
      const res = await fetch("/api/coupons/share-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ couponId, to: emailInput.trim() }),
      })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error || "No se pudo enviar")
      setEmailNotice("Correo enviado a " + emailInput.trim() + ".")
      setEmailInput("")
    } catch (err) {
      setEmailNotice(err instanceof Error ? err.message : "Error de conexión")
    } finally {
      setEmailBusy(false)
    }
  }

  async function publishInstagram() {
    if (storeDiscountPending) return
    setIgBusy(true); setIgNotice("")
    try {
      const res = await fetch("/api/connect/instagram/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coupon: couponId }),
      })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error || "No se pudo publicar")
      setIgDone(true)
      setIgNotice("Publicado en Instagram.")
    } catch (err) {
      setIgNotice(err instanceof Error ? err.message : "Error de conexión")
    } finally {
      setIgBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button className="w-full" variant="outline">
          <Share2 aria-hidden="true" /> Compartir
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[88dvh] overflow-y-auto overscroll-contain">
        <DialogHeader>
          <DialogTitle>Compartir tu cupón</DialogTitle>
          <DialogDescription>
            Elige cómo llevar el enlace y la imagen a tus clientes. Tú confirmas antes de enviar.
          </DialogDescription>
        </DialogHeader>

        {/* Vista previa de la imagen */}
        {status === "loading" && <p role="status" className="text-sm text-muted-foreground">Preparando la imagen…</p>}
        {status === "failed" && <p role="status" className="text-sm text-muted-foreground">No se pudo preparar el PNG. Puedes compartir solo el enlace.</p>}
        {status === "ready" && image && previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt="Vista previa del cupón" className="mx-auto max-h-40 rounded-lg border object-contain" />
        )}

        <div className="grid gap-2">
          {storeDiscountPending && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <p className="font-medium">Descuento de tienda pendiente</p>
              <p className="mt-1">Antes de publicar en Instagram, configura y confirma el mismo código en Jumpseller.</p>
              <a className="mt-2 inline-block font-medium underline" href={`/dashboard/mis-cupones#descuento-${couponId}`} onClick={() => setOpen(false)}>Configurar descuento</a>
            </div>
          )}
          {/* Instagram */}
          {instagramLabel && (
            <div className="rounded-md border p-3 flex flex-col gap-2">
              <p className="text-sm font-medium flex items-center gap-2">
                <Instagram className="h-4 w-4" aria-hidden="true" />
                Instagram · <span className="font-normal text-muted-foreground">{instagramLabel}</span>
              </p>
              {imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageUrl} alt="Portada que se publicará" className="mx-auto max-h-32 rounded border object-contain" />
              ) : (
                <p className="text-xs text-muted-foreground">Genera y guarda una pieza en &ldquo;Preparar imagen&rdquo; para activar la publicación directa.</p>
              )}
              {igNotice && (
                <p role={igDone ? "status" : "alert"} className={igDone ? "text-sm text-green-700" : "text-sm text-destructive"}>{igNotice}</p>
              )}
              {!igDone && (
                <Button
                  size="sm"
                  disabled={igBusy || !imageUrl || storeDiscountPending}
                  onClick={publishInstagram}
                  className="gap-2"
                >
                  <Instagram className="h-3.5 w-3.5" aria-hidden="true" />
                  {igBusy ? "Publicando…" : "Publicar en Instagram"}
                </Button>
              )}
            </div>
          )}

          {/* WhatsApp */}
          {canShare ? (
            <Button type="button" onClick={share} disabled={sharing}>
              <Share2 aria-hidden="true" /> Compartir desde el dispositivo
            </Button>
          ) : null}
          <Button asChild variant={canShare ? "outline" : "default"}>
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
              <MessageCircle aria-hidden="true" /> Enviar enlace por WhatsApp
            </a>
          </Button>

          {/* Correo */}
          <form onSubmit={sendEmail} className="flex flex-col gap-1.5">
            <label className="text-sm font-medium flex items-center gap-2" htmlFor={emailId}>
              <Mail className="h-4 w-4" aria-hidden="true" />
              Enviar por correo
            </label>
            <div className="flex gap-2">
              <Input
                id={emailId}
                type="email"
                placeholder="correo@ejemplo.com"
                value={emailInput}
                onChange={e => setEmailInput(e.target.value)}
                disabled={emailBusy}
                className="flex-1"
              />
              <Button type="submit" size="sm" disabled={emailBusy || !emailInput.trim()}>
                {emailBusy ? "Enviando…" : "Enviar"}
              </Button>
            </div>
            {emailNotice && <p role="status" className="text-xs text-muted-foreground">{emailNotice}</p>}
          </form>

          {/* Enlace */}
          <Button type="button" variant="outline" onClick={copyLink} className="gap-2">
            {copied ? <><Link2 aria-hidden="true" /> Copiado</> : <><Copy aria-hidden="true" /> Copiar enlace</>}
          </Button>

          {/* Descargar PNG */}
          <Button type="button" variant="outline" onClick={download} disabled={!image} className="gap-2">
            <Download aria-hidden="true" /> Descargar PNG
          </Button>

          {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
