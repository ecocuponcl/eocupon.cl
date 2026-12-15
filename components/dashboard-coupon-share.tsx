"use client"

import { useEffect, useState } from "react"
import { Download, MessageCircle, Share2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import {
  type CouponSharingData, openCouponFileShare, prepareCouponPng, supportsCouponFileShare,
} from "@/lib/coupon-sharing"

export function DashboardCouponShare({ data }: { data: CouponSharingData }) {
  const [open, setOpen] = useState(false)
  const [image, setImage] = useState<File | null>(null)
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading")
  const [sharing, setSharing] = useState(false)
  const [notice, setNotice] = useState("")
  const { imagePath, fileName } = data

  function onOpenChange(next: boolean) {
    if (next) {
      setImage(null)
      setStatus("loading")
      setNotice("")
    }
    setOpen(next)
  }

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void prepareCouponPng({ imagePath, fileName }, controller.signal).then(file => {
      if (!controller.signal.aborted) {
        setImage(file)
        setStatus(file ? "ready" : "failed")
      }
    })
    return () => controller.abort()
  }, [open, imagePath, fileName])

  const canShare = image !== null && typeof navigator !== "undefined" && supportsCouponFileShare(navigator, image)

  async function share() {
    if (!image) return
    setSharing(true)
    setNotice("")
    const result = await openCouponFileShare(navigator, image, data)
    setSharing(false)
    if (result === "opened") setOpen(false)
    if (result === "unavailable") setNotice("No se pudo adjuntar desde este navegador. Descarga el PNG o envía el enlace.")
  }

  function download() {
    if (!image) return
    const url = URL.createObjectURL(image)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = image.name
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button className="w-full" variant="outline">
          <Share2 aria-hidden="true" /> Compartir cupón con imagen
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Comparte tu cupón</DialogTitle>
          <DialogDescription>
            Lleva la imagen y el enlace de activación a WhatsApp. Tú eliges el chat y confirmas el envío.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {status === "loading" && <p role="status" className="text-sm text-muted-foreground">Preparando la imagen…</p>}
          {status === "failed" && <p role="status" className="text-sm text-muted-foreground">No se pudo preparar el PNG. Puedes enviar el enlace.</p>}
          {status === "ready" && !canShare && <p role="status" className="text-sm text-muted-foreground">Este navegador no puede adjuntar archivos directamente. Descarga el PNG y adjúntalo en WhatsApp.</p>}
          {canShare && (
            <Button type="button" onClick={share} disabled={sharing}>
              <Share2 aria-hidden="true" /> Compartir imagen y enlace
            </Button>
          )}
          <Button asChild variant={canShare ? "outline" : "default"}>
            <a href={data.whatsappUrl} target="_blank" rel="noopener noreferrer">
              <MessageCircle aria-hidden="true" /> Enviar enlace por WhatsApp
            </a>
          </Button>
          <Button type="button" variant="outline" onClick={download} disabled={!image}>
            <Download aria-hidden="true" /> Descargar PNG
          </Button>
          {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
