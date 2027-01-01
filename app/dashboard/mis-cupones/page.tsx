"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { Creative } from "@/components/creative"
import { CouponCard } from "@/components/coupon-card"
import { DashboardCouponShare } from "@/components/dashboard-coupon-share"
import { couponSharingData } from "@/lib/coupon-sharing"
import { SITE_URL } from "@/lib/site-url"
import { effectivePlan, limitsFor } from "@/lib/plans"
import { Button } from "@/components/ui/button"
import { AlertCircle, Plus, Search, Filter } from "lucide-react"
import { Input } from "@/components/ui/input"
import Link from "next/link"

/** Label de la cuenta Instagram conectada (null = sin conexión o sin plan). */
type InstagramAccount = { label: string } | null

interface Coupon {
  id: string
  title: string
  discount_percentage: number
  coupon_code: string
  business_name: string
  generated_image_url: string | null
  logo_url: string | null
  is_public: boolean
  expires_campaign_at: string | null
  views: number
  shares_count: number
  created_at: string
  store_discount_state: string | null
}

const storeDiscountLabels: Record<string, string> = {
  pending_config: "Descuento pendiente de configurar en la tienda",
  confirmed_in_store: "Descuento confirmado en la tienda",
  order_associated: "Pedido de la tienda asociado a este código",
}

/**
 * Estado del descuento en Jumpseller, con confirmación manual del comercio.
 * EcoCupon administra la campaña; la tienda conserva precios y checkout.
 * Ningún estado se infiere solo: el comercio confirma y los pedidos llegan por
 * webhook firmado con registro idempotente por order_id.
 */
function StoreDiscount({ coupon, onConfirmed }: {
  coupon: { id: string; coupon_code: string; store_discount_state: string | null }
  onConfirmed: (state: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [verification, setVerification] = useState("")
  const state = coupon.store_discount_state ?? "pending_config"
  const label = storeDiscountLabels[state] ?? storeDiscountLabels.pending_config
  return (
    <details id={`descuento-${coupon.id}`} open={state === "pending_config" ? true : undefined} className="scroll-mt-24 rounded-md border p-3 text-sm">
      <summary className="cursor-pointer font-medium" aria-label={label}>{label}</summary>
      <p className="mt-2 text-xs text-muted-foreground">
        Cupón creado en Ecocupon con el código <strong>{coupon.coupon_code}</strong>. El descuento en tu
        tienda se configura manualmente con ese mismo código. La asociación automática de pedidos requiere validar la conexión de pedidos y su firma; un pedido no cuenta como canje validado.
      </p>
      <ol className="mt-2 list-decimal pl-5 text-xs text-muted-foreground">
        <li>En el panel de Jumpseller crea una promoción «Productos seleccionados» con condición de cupón usando el código {coupon.coupon_code} (requiere plan Jumpseller Pro o superior).</li>
        <li>Define la misma vigencia y los topes que anuncia tu promoción en Ecocupon.</li>
        <li>Guarda la promoción y pulsa el botón de abajo para reflejar el estado real.</li>
      </ol>
      <Button size="sm" variant="outline" className="mt-2 mr-2" disabled={busy}
        onClick={async () => {
          setBusy(true); setError(""); setVerification("")
          try {
            const res = await fetch("/api/coupons/store-discount", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ couponId: coupon.id, verify: true }),
            })
            const data = await res.json()
            if (!res.ok) throw Error(data.error || "No se pudo verificar")
            setVerification(data.matched
              ? "Código, porcentaje, producto y vigencia comprobados. Revisa las demás condiciones en la tienda y confirma."
              : (data.reasons ?? []).join(" "))
          } catch (e) { setError(e instanceof Error ? e.message : "Error de conexión") }
          finally { setBusy(false) }
        }}>Consultar promoción en Jumpseller</Button>
      {verification && <p role="status" className="mt-2 text-xs">{verification}</p>}
      {state === "pending_config" && (
        <Button size="sm" variant="outline" className="mt-2" disabled={busy}
          onClick={async () => {
            setBusy(true); setError("")
            try {
              const res = await fetch("/api/coupons/store-discount", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ couponId: coupon.id }),
              })
              const data = await res.json()
              if (!res.ok) throw Error(data.error || "Intenta nuevamente")
              onConfirmed("confirmed_in_store")
            } catch (e) { setError(e instanceof Error ? e.message : "Error de conexión") }
            finally { setBusy(false) }
          }}>
          {busy ? "Guardando…" : "Ya configuré el código en mi tienda"}
        </Button>
      )}
      {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
    </details>
  )
}

export default function MisCuponesPage() {
  const [coupons, setCoupons] = useState<Coupon[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [catalogAllowed, setCatalogAllowed] = useState(false)
  const [linkedCoupons, setLinkedCoupons] = useState<Set<string>>(new Set())
  const [creativeAllowed, setCreativeAllowed] = useState(false)
  const [instagramAccount, setInstagramAccount] = useState<InstagramAccount>(null)
  const [instagramAllowed, setInstagramAllowed] = useState(false)

  useEffect(() => {
    const supabase = createClient()

    async function fetchCoupons() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setLoading(false)
        return
      }

      const [couponsResult, profileResult] = await Promise.all([
        supabase
          .from("coupons")
          .select("id, title, business_name, coupon_code, discount_percentage, generated_image_url, logo_url, is_public, expires_campaign_at, views, shares_count, created_at, store_discount_state")
          .eq("user_id", user.id)
          .gt("discount_percentage", 0)
          .order("created_at", { ascending: false }),
        supabase
          .from("profiles")
          .select("plan_type, trial_ends_at, plan_ends_at")
          .eq("id", user.id)
          .single(),
      ])

      if (couponsResult.error) {
        setError("No pudimos cargar tus cupones. Intenta recargar la página.")
      } else if (couponsResult.data) {
        setCoupons(couponsResult.data)
      }
      const profile = profileResult.data
      const plan = effectivePlan(profile?.plan_type, profile?.trial_ends_at, profile?.plan_ends_at)
      const limits = limitsFor(plan)
      const catalog = limits.catalogAccess
      setCatalogAllowed(catalog)
      setCreativeAllowed(plan !== "free")
      setInstagramAllowed(limits.instagram)

      // Consultar estado de conexiones (Instagram + catálogo Jumpseller)
      // independientemente del plan para conocer la cuenta conectada.
      try {
        const status = await fetch("/api/connect/status?page=0", { cache: "no-store" })
        if (status.ok) {
          const data = await status.json()
          if (catalog) {
            setLinkedCoupons(new Set<string>((data.offers ?? []).map((o: {coupon_id:string}) => o.coupon_id)))
          }
          const ig = (data.accounts ?? []).find(
            (a: { provider: string; label?: string }) => a.provider === "instagram" && a.label
          )
          if (ig?.label && limits.instagram) setInstagramAccount({ label: ig.label })
        }
      } catch { /* las promociones locales siguen disponibles */ }

      setLoading(false)
    }

    fetchCoupons()
  }, [])

  const filteredCoupons = coupons.filter(coupon =>
    coupon.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    coupon.business_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    coupon.coupon_code.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const handleTogglePublic = async (id: string, isPublic: boolean) => {
    setError(null)
    const supabase = createClient()
    const { error } = await supabase
      .from("coupons")
      .update({ is_public: !isPublic })
      .eq("id", id)

    if (error) {
      setError("No se pudo cambiar la visibilidad del cupón.")
      return
    }
    setCoupons(coupons.map(c =>
      c.id === id ? { ...c, is_public: !isPublic } : c
    ))
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Mis Cupones</h1>
          <p className="text-muted-foreground">
            Tienes {coupons.length} {coupons.length === 1 ? "cupón" : "cupones"} creados
          </p>
        </div>
        <Button asChild className="bg-primary hover:bg-primary/90">
          <Link href="/dashboard/crear">
            <Plus className="mr-2 h-4 w-4" />
            Crear Nuevo
          </Link>
        </Button>
      </div>

      {coupons.length > 0 && (
        <div className="flex items-center gap-2">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar cupones..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
          <Button variant="outline" size="icon" aria-label="Filtrar cupones">
            <Filter className="h-4 w-4" />
          </Button>
        </div>
      )}

      {filteredCoupons.length === 0 ? (
        <div className="text-center py-12 bg-card rounded-xl border border-border">
          <div className="w-16 h-16 bg-secondary rounded-full flex items-center justify-center mx-auto mb-4">
            <Plus className="h-8 w-8 text-secondary-foreground" />
          </div>
          <h3 className="text-lg font-semibold mb-2">
            {searchTerm ? "No se encontraron cupones" : "No tienes cupones aún"}
          </h3>
          <p className="text-muted-foreground mb-4">
            {searchTerm
              ? "Intenta con otros términos de búsqueda"
              : "Crea tu primer cupón y compártelo con tus clientes"
            }
          </p>
          {!searchTerm && (
            <Button asChild className="bg-primary hover:bg-primary/90">
              <Link href="/dashboard/crear">
                <Plus className="mr-2 h-4 w-4" />
                Crear mi primer cupón
              </Link>
            </Button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredCoupons.map((coupon) => {
            const share = couponSharingData(coupon, SITE_URL)
            return (
              <div key={coupon.id} className="flex flex-col gap-3">
                <CouponCard
                  coupon={coupon}
                  previewFrom="mis-cupones"
                  onTogglePublic={() => handleTogglePublic(coupon.id, coupon.is_public)}
                  showActions
                  shareAction={share ? (
                    <DashboardCouponShare
                      data={share}
                      couponId={coupon.id}
                      imageUrl={coupon.generated_image_url}
                      instagramLabel={instagramAccount?.label ?? null}
                      storeDiscountPending={linkedCoupons.has(coupon.id) && !["confirmed_in_store", "order_associated"].includes(coupon.store_discount_state ?? "")}
                    />
                  ) : null}
                />
                {creativeAllowed && process.env.NEXT_PUBLIC_CREATIVE_ENABLED === "true" && <Creative couponId={coupon.id} catalogAllowed={catalogAllowed} isPublic={coupon.is_public} instagramLabel={instagramAccount?.label ?? null} />}
                {catalogAllowed && (linkedCoupons.has(coupon.id) || ["confirmed_in_store","order_associated"].includes(coupon.store_discount_state ?? "")) && <StoreDiscount coupon={coupon} onConfirmed={state => setCoupons(coupons.map(c => c.id === coupon.id ? { ...c, store_discount_state: state } : c))} />}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

