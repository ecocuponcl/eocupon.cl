"use client"

import type { CouponDashboardSource } from "@/lib/coupon-navigation"
import { useState, type ReactNode } from "react"
import { couponArtworkUrl } from "@/lib/coupon-artwork-url"
import Link from "next/link"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Download, Share2, MessageCircle, Copy, Check, Eye, Globe, Pencil, QrCode } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

interface Coupon {
  id: string
  title: string
  discount_percentage: number
  coupon_code: string
  business_name: string
  generated_image_url: string | null
  logo_url?: string | null
  is_public: boolean
  views: number
  shares_count: number
  created_at: string
}

interface CouponCardProps {
  coupon: Coupon
  showActions?: boolean
  previewFrom: CouponDashboardSource
  onTogglePublic?: () => void
  /** undefined conserva las acciones antiguas; null las oculta para un borrador. */
  shareAction?: ReactNode
}

export function CouponCard({ coupon, showActions, previewFrom, onTogglePublic, shareAction }: CouponCardProps) {
  const [copied, setCopied] = useState(false)
  const artwork = couponArtworkUrl(coupon)

  const handleCopyLink = () => {
    const link = `${window.location.origin}/cupon/${coupon.id}`
    navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleWhatsApp = () => {
    const text = `${coupon.title} - ${coupon.discount_percentage}% OFF con el código ${coupon.coupon_code}. Ver cupón: ${window.location.origin}/cupon/${coupon.id}?canal=whatsapp`
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank")
  }

  const handleDownload = async () => {
    try {
      const response = await fetch(artwork)
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `cupon-${coupon.coupon_code}.png`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (error) {
      console.error("Error downloading:", error)
    }
  }

  return (
    <Card className="group overflow-hidden border-border transition-shadow hover:shadow-lg">
      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={artwork}
            alt={coupon.title}
            className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105"
          />

        {coupon.is_public && (
          <div className="absolute left-3 top-3 rounded-full bg-secondary px-2 py-1 text-xs font-medium text-secondary-foreground">
            Publicado
          </div>
        )}
      </div>
      <CardContent className="p-4">
        <div className="mb-3">
          <h3 className="font-semibold text-foreground line-clamp-1">{coupon.title}</h3>
          <p className="text-sm text-muted-foreground">{coupon.business_name}</p>
        </div>
        <div className="mb-4 rounded-lg bg-[#fff2e8] p-2 text-center">
          <span className="font-mono text-sm font-bold text-secondary-foreground">{coupon.coupon_code}</span>
        </div>
        <div className="mb-4 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Eye className="h-3 w-3" />
            {coupon.views} vistas
          </span>
          <span className="flex items-center gap-1">
            <Share2 className="h-3 w-3" />
            {coupon.shares_count} compartidos
          </span>
        </div>
        {shareAction !== undefined ? (
          <div className="grid gap-2">
            {shareAction}
            <Button variant="outline" size="sm" asChild><Link href={`/cupon/${coupon.id}?desde=${previewFrom}`}><Eye className="h-4 w-4" /> Ver cupón</Link></Button>
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" className="min-w-0 gap-1" onClick={handleDownload}>
            <Download className="h-4 w-4" />
            <span>Descargar</span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="min-w-0 gap-1">
                <Share2 className="h-4 w-4" />
                <span>Compartir</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleWhatsApp}>
                <MessageCircle className="mr-2 h-4 w-4" />
                Enviar por WhatsApp
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleCopyLink}>
                {copied ? (
                  <>
                    <Check className="mr-2 h-4 w-4" />
                    Enlace copiado
                  </>
                ) : (
                  <>
                    <Copy className="mr-2 h-4 w-4" />
                    Copiar enlace
                  </>
                )}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href={`/cupon/${coupon.id}?desde=${previewFrom}`}>
                  <Eye className="mr-2 h-4 w-4" />
                  Ver cupón
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        )}
        {showActions && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" className={onTogglePublic ? "min-w-0 gap-1" : "col-span-2 min-w-0 gap-1"} asChild>
              <Link href={`/dashboard/${coupon.id}/editar`}>
                <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Editar</span>
              </Link>
            </Button>
            {onTogglePublic ? (
              <Button
                variant="outline"
                size="sm"
                className="min-w-0 gap-1"
                onClick={onTogglePublic}
                aria-label={coupon.is_public ? "Ocultar de la cuponera" : "Publicar en la cuponera"}
              >
                <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{coupon.is_public ? "Ocultar" : "Publicar"}</span>
              </Button>
            ) : null}
          </div>
        )}
        {showActions && (
          <Link href={`/dashboard/${coupon.id}/validar`} className="mt-3 block">
            <Button variant="outline" size="sm" className="w-full gap-2">
              <QrCode className="h-3.5 w-3.5" />
              Validar canjes
            </Button>
          </Link>
        )}
      </CardContent>
    </Card>
  )
}
