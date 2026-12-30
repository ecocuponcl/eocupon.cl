"use client"

/**
 * InstagramPublishButton
 *
 * Publica una promoción en Instagram directamente desde el panel.
 * Reutiliza POST /api/connect/instagram/publish (lib/connect/service.publish).
 *
 * Requisitos de la API:
 *   - El cupón debe ser público y vigente.
 *   - Si tiene producto vinculado, store_discount_state debe ser
 *     confirmed_in_store u order_associated.
 *   - generated_image_url debe apuntar a /api/coupon-image o a una pieza
 *     Creative guardada como portada (/api/creative/cover-piece/…).
 *
 * El componente muestra:
 *   1. La cuenta de Instagram conectada (label del account).
 *   2. Una vista previa de la imagen que se publicará.
 *   3. Confirmación explícita antes de enviar.
 */

import { useState } from "react"
import { Instagram } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"

interface Props {
  couponId: string
  /** Texto corto: título del cupón o nombre del negocio. Solo para la UI. */
  couponLabel: string
  /** URL de la imagen de portada ya generada (generated_image_url). Puede ser null. */
  imageUrl: string | null
  /** Label de la cuenta Instagram conectada (ej. "@mitienda"). Null = no conectada. */
  instagramLabel: string | null
  /** Si false el botón no se muestra (plan free u otro gate previo). */
  allowed: boolean
  /** Callback cuando la publicación termina con éxito. */
  onPublished?: () => void
}

export function InstagramPublishButton({
  couponId,
  couponLabel,
  imageUrl,
  instagramLabel,
  allowed,
  onPublished,
}: Props) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const [done, setDone] = useState(false)

  if (!allowed || !instagramLabel) return null

  async function publish() {
    setBusy(true)
    setNotice("")
    try {
      const res = await fetch("/api/connect/instagram/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coupon: couponId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "No se pudo publicar")
      setDone(true)
      setNotice("Publicado en Instagram.")
      onPublished?.()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Error de conexión")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) { setNotice(""); setDone(false) } }}>
      <DialogTrigger asChild>
        <Button variant="outline" className="w-full gap-2">
          <Instagram className="h-4 w-4" aria-hidden="true" />
          Publicar en Instagram
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Publicar en Instagram</DialogTitle>
          <DialogDescription>
            Se publicará en la cuenta <strong>{instagramLabel}</strong>. Revisa la imagen y confirma antes de continuar. No se puede deshacer.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt={`Vista previa · ${couponLabel}`}
              className="mx-auto max-h-64 rounded-lg border object-contain"
            />
          ) : (
            <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
              Sin imagen de portada. Genera y guarda una pieza en &ldquo;Preparar imagen&rdquo; antes de publicar.
            </p>
          )}

          {notice && (
            <p role={done ? "status" : "alert"} className={done ? "text-sm text-green-700" : "text-sm text-destructive"}>
              {notice}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancelar</Button>
          {!done && (
            <Button
              disabled={busy || !imageUrl}
              onClick={publish}
              className="gap-2"
            >
              <Instagram className="h-4 w-4" aria-hidden="true" />
              {busy ? "Publicando…" : "Confirmar y publicar"}
            </Button>
          )}
          {done && (
            <Button variant="outline" onClick={() => setOpen(false)}>Cerrar</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
