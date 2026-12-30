"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { createClient } from "@/lib/supabase/client"
import { SITE_URL } from "@/lib/site-url"
import { Creative } from "@/components/creative"
import { usePlan } from "@/hooks/use-plan"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FieldGroup, Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Sparkles, Globe, Download, MessageCircle, Copy, Check, AlertCircle, QrCode, Gift, Store, Search, X } from "lucide-react"

type StoreProduct = {
  id: string
  title: string
  sku: string | null
  variant: string
  price: number | null
  discount_price: number | null
  stock: number | null
  image_url: string | null
  description: string | null
  permalink: string | null
}

function formatPrice(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null
  return "$" + value.toLocaleString("es-CL")
}

function buildImageUrl(
  title: string,
  business: string,
  code: string,
  discount: string,
  logo = "",
  url = "",
) {
  const params = new URLSearchParams()
  params.set("title", title)
  params.set("business", business)
  params.set("code", code)
  params.set("discount", String(parseInt(discount, 10) || 0))
  if (logo) params.set("logo", logo)
  if (url) params.set("url", url)
  params.set("v", "2")
  return `/api/coupon-image?${params.toString()}`
}

export default function CreateCouponPage() {
  const router = useRouter()
  const { limits, effective, loading: planLoading } = usePlan()

  const query = useSearchParams()
  const initialProductId = query.get("producto") || ""
  const selectedProductTitle = query.get("titulo")?.slice(0, 60) || ""
  const selectedProductSku = query.get("sku") || ""
  // Params del wizard de preparación (vienen de /dashboard/preparar)
  const wizardTitulo = query.get("titulo")?.slice(0, 60) || ""
  const wizardDescuento = query.get("descuento") || ""
  const wizardVigencia = query.get("vigencia") || ""
  const wizardCondiciones = query.get("condiciones")?.slice(0, 300) || ""

  const [title, setTitle] = useState(() =>
    query.has("producto") ? query.get("titulo")?.slice(0, 60) || "" : (wizardTitulo || "")
  )
  const [description, setDescription] = useState("")
  const [conditions, setConditions] = useState(() => wizardCondiciones || "")
  const [discountPercentage, setDiscountPercentage] = useState(() =>
    wizardDescuento && Number(wizardDescuento) >= 1 && Number(wizardDescuento) <= 100
      ? wizardDescuento
      : "20"
  )
  const [couponCode, setCouponCode] = useState("")
  const [businessName, setBusinessName] = useState("")
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [redemptionPeriod, setRedemptionPeriod] = useState("once")
  const [expiresAt, setExpiresAt] = useState(() => wizardVigencia || "")
  const [maxRedemptions, setMaxRedemptions] = useState("")
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(false)
  const [loyaltyGoal, setLoyaltyGoal] = useState("10")
  const [loyaltyPrize, setLoyaltyPrize] = useState("")

  const [storeLabel, setStoreLabel] = useState<string | null>(null)
  const [storeProducts, setStoreProducts] = useState<StoreProduct[]>([])
  const [storeSearch, setStoreSearch] = useState("")
  const [selectedProduct, setSelectedProduct] = useState<StoreProduct | null>(null)
  const [instagramLabel, setInstagramLabel] = useState<string | null>(null)

  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [savedCouponId, setSavedCouponId] = useState<string | null>(null)
  const [savedPublic, setSavedPublic] = useState(false)
  const [creativeBalance, setCreativeBalance] = useState<{remaining:number; ai_available:boolean} | null>(null)
  const [ignoreInitialProduct, setIgnoreInitialProduct] = useState(false)
  const [finalImageUrl, setFinalImageUrl] = useState<string | null>(null)

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_CREATIVE_ENABLED !== "true") return
    let active = true
    void fetch("/api/creative/balance", {cache:"no-store"}).then(r => r.ok ? r.json() : null).then(b => {
      if (active && b && b.plan !== "free" && b.plan && Number.isFinite(b.remaining)) setCreativeBalance({remaining:b.remaining, ai_available:!!b.ai_available})
    }).catch(() => {})
    return () => {active = false}
  }, [])

  const applyProduct = (product: StoreProduct) => {
    setSelectedProduct(product)
    setTitle((current) => (!current || current === selectedProductTitle || current === selectedProduct?.title.slice(0, 60) ? product.title.slice(0, 60) : current))
    setDescription(current => !current || current === selectedProduct?.description?.slice(0, 500) ? (product.description ?? "").slice(0, 500) : current)
  }

  useEffect(() => {
    let active = true
    void createClient().auth.getUser().then(({ data }) => {
      const business = data.user?.user_metadata?.business_name
      if (active && typeof business === "string" && business.trim())
        setBusinessName((current) => current || business.trim())
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    const params = new URLSearchParams({ page: "0" })
    if (storeSearch.trim()) params.set("q", storeSearch.trim())
    if (initialProductId && !ignoreInitialProduct) params.set("product", initialProductId)
    const timer = setTimeout(() => {
      void fetch("/api/connect/status?" + params.toString(), { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!active || !data) return
          const shop = data.accounts?.find((a: { provider: string; label?: string }) => a.provider === "jumpseller")
          if (shop?.label && data.plan && (data.plan === "business" || data.plan === "agencia")) {
            setStoreLabel(shop.label)
            setBusinessName((current) => current || shop.label)
          }
          const ig = data.accounts?.find((a: { provider: string; label?: string }) => a.provider === "instagram" && a.label)
          if (ig?.label) setInstagramLabel(ig.label)
          if (Array.isArray(data.products)) setStoreProducts(data.products)
          if (!ignoreInitialProduct && data.selectedProduct) {
            setSelectedProduct((current) => {
              if (current) return current
              const p = data.selectedProduct as StoreProduct
              setTitle((cur) => (!cur || cur === selectedProductTitle ? p.title.slice(0, 60) : cur))
              if (p.description) setDescription((cur) => cur || p.description!.slice(0, 500))
              return p
            })
          }
        })
        .catch(() => {})
    }, storeSearch.trim() ? 250 : 0)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [initialProductId, selectedProductTitle, storeSearch, ignoreInitialProduct])

  // Preview sin QR hasta que existe el id del cupón; tras guardar usamos la
  // imagen final (con QR) para que lo que se vea sea exactamente lo que se comparte.
  const previewUrl =
    savedCouponId && finalImageUrl
      ? finalImageUrl
      : buildImageUrl(title, businessName, couponCode, discountPercentage, logoUrl || "", "")

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      const form = new FormData()
      form.append("file", file)
      const res = await fetch("/api/upload-logo", { method: "POST", body: form })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Error al subir el logo")
      setLogoUrl(json.url)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al subir el logo")
    } finally {
      setUploading(false)
    }
  }

  const generateCode = () => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    let code = ""
    for (let i = 0; i < 8; i++) code += chars.charAt(Math.floor(Math.random() * chars.length))
    setCouponCode(code)
  }

  const handleSave = async (isPublic = false) => {
    if (initialProductId && !ignoreInitialProduct && !selectedProduct) {
      setError("Espera a que cargue el producto de tu tienda antes de guardar, o selecciona otro producto.")
      return
    }
    if (!title || !couponCode || !businessName) {
      setError("Por favor completa todos los campos requeridos")
      return
    }
    setError(null)
    setIsSaving(true)
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error("No autenticado")

      // Imagen base (sin QR) para guardar de inmediato.
      const baseImageUrl = buildImageUrl(
        title,
        businessName,
        couponCode,
        discountPercentage,
        logoUrl || "",
        "",
      )

      const { data, error } = await supabase
        .from("coupons")
        .insert({
          user_id: user.id,
          title,
          description: description.trim(),
          conditions: conditions.trim() || null,
          discount_percentage: parseInt(discountPercentage, 10) || 0,
          coupon_code: couponCode,
          business_name: businessName,
          generated_image_url: baseImageUrl,
          logo_url: logoUrl,
          is_public: isPublic,
          // Una tarjeta de premios necesita sellos repetidos: su política de
          // canje es obligatoriamente "sin límite".
          redemption_period: loyaltyEnabled ? "unlimited" : redemptionPeriod,
          expires_campaign_at: expiresAt ? new Date(expiresAt).toISOString() : null,
          max_total_redemptions: maxRedemptions ? parseInt(maxRedemptions, 10) : null,
          loyalty_goal: loyaltyEnabled
            ? Math.max(2, Math.min(30, parseInt(loyaltyGoal, 10) || 10))
            : null,
          loyalty_prize: loyaltyEnabled ? loyaltyPrize.trim() || null : null,
        })
        .select()
        .single()

      if (error) throw error

      // Ahora que existe el id, regeneramos la imagen con el QR apuntando al cupón.
      const finalUrl = buildImageUrl(
        title,
        businessName,
        couponCode,
        discountPercentage,
        logoUrl || "",
        `${SITE_URL}/cupon/${data.id}?canal=qr`,
      )
      // El cupón ya existe; si este update falla solo se pierde la URL de la
      // imagen generada, así que no abortamos el guardado.
      const { error: imageError } = await supabase
        .from("coupons")
        .update({ generated_image_url: finalUrl })
        .eq("id", data.id)

      if (imageError) {
        console.error("No se pudo persistir la imagen del cupón:", imageError.message)
      }

      setFinalImageUrl(finalUrl)
      const product = selectedProduct?.id
      if (product) {
        const linked = await fetch("/api/connect/jumpseller/link", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ product, coupon: data.id }),
        }).catch(() => null)
        if (!linked?.ok) setError("Cupón guardado. Vuelve a asociar el producto en Integraciones.")
      }
      setSavedPublic(Boolean(data.is_public))
      setSavedCouponId(data.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar")
    } finally {
      setIsSaving(false)
    }
  }

  const handleWhatsApp = () => {
    const text = `${title} - ${discountPercentage}% OFF con el código ${couponCode}. ${savedCouponId ? `Ver cupón: ${SITE_URL}/cupon/${savedCouponId}?canal=whatsapp` : ""}`
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank")
  }

  const handleCopyLink = () => {
    if (savedCouponId) {
      navigator.clipboard.writeText(`${SITE_URL}/cupon/${savedCouponId}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const handleDownload = async () => {
    try {
      const response = await fetch(finalImageUrl || previewUrl)
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `cupon-${couponCode || "descuento"}.png`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      setError("No se pudo descargar la imagen")
    }
  }

  return (
    <div className="mx-auto min-w-0 max-w-6xl space-y-6 sm:space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-foreground">{savedCouponId ? "Cupón guardado" : "Crear cupón"}</h1>
        <p className="text-muted-foreground">Primero guarda la oferta y su QR. Después prepara la publicidad con foto propia o del catálogo, con o sin IA.</p>
        {!savedCouponId && creativeBalance && <p className="mt-2 text-sm font-medium text-primary">{creativeBalance.remaining} composiciones disponibles este mes · {creativeBalance.ai_available ? "IA disponible" : "composición sin IA"}</p>}
      </div>

      {(selectedProduct || (!ignoreInitialProduct && selectedProductTitle) || storeLabel) && (
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {selectedProduct?.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selectedProduct.image_url}
                    alt={selectedProduct.title}
                    className="h-14 w-14 rounded-lg border border-border object-cover bg-background"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Store className="h-5 w-5" />
                  </div>
                )}
                <div>
                  <p className="text-sm font-semibold">
                    {selectedProduct
                      ? "Producto de Jumpseller vinculado"
                      : (!ignoreInitialProduct && selectedProductTitle)
                        ? "Promoción desde Jumpseller"
                        : `Catálogo conectado · ${storeLabel}`}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {selectedProduct ? (
                      <>
                        {selectedProduct.title}
                        {selectedProduct.sku ? ` · SKU ${selectedProduct.sku}` : ""}
                        {formatPrice(selectedProduct.discount_price ?? selectedProduct.price)
                          ? ` · ${formatPrice(selectedProduct.discount_price ?? selectedProduct.price)}`
                          : ""}
                        {selectedProduct.stock !== null ? ` · Stock ${selectedProduct.stock}` : ""}
                      </>
                    ) : (!ignoreInitialProduct && selectedProductTitle) ? (
                      <>
                        {selectedProductTitle}
                        {selectedProductSku ? ` · SKU ${selectedProductSku}` : ""}
                      </>
                    ) : (
                      "Busca y selecciona un producto para precargar datos en tu cupón."
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {(selectedProduct || (initialProductId && !ignoreInitialProduct)) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => { setIgnoreInitialProduct(true); setSelectedProduct(null) }}
                  >
                    <X className="mr-1 h-4 w-4" />
                    Quitar
                  </Button>
                )}
                <Link href="/integraciones?onboarding=jumpseller#comercios" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                  Ir al catálogo
                </Link>
              </div>
            </div>
            {storeLabel && !selectedProduct && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="search"
                    placeholder="Buscar producto de Jumpseller por nombre o SKU..."
                    value={storeSearch}
                    onChange={(e) => setStoreSearch(e.target.value)}
                    className="bg-background pl-9"
                  />
                </div>
                {storeProducts.length > 0 && (
                  <div className="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
                    {storeProducts.slice(0, 8).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyProduct(p)}
                        className="flex items-center gap-3 rounded-lg border border-border bg-background p-2.5 text-left transition-colors hover:border-primary"
                      >
                        {p.image_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.image_url}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">{p.title}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {p.sku ? `${p.sku} · ` : ""}
                            {formatPrice(p.discount_price ?? p.price) ?? "Sin precio"}
                            {p.stock !== null ? ` · Stock ${p.stock}` : ""}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {savedCouponId && !planLoading && effective !== "free" && process.env.NEXT_PUBLIC_CREATIVE_ENABLED === "true" && (
        <Card className="border-primary/30">
          <CardHeader><CardTitle>Preparar publicidad</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">El cupón ya está guardado. Elige la foto del producto, el fondo automático o con IA. Revisa el resultado antes de compartir.</p>
            <Creative couponId={savedCouponId} catalogAllowed={limits.catalogAccess} isPublic={savedPublic} instagramLabel={instagramLabel} />
          </CardContent>
        </Card>
      )}
      <div className="grid gap-8 lg:grid-cols-2">
        {/* Preview Section */}
        <div className="space-y-6">
          <Card className="border-border">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Sparkles className="h-5 w-5 text-primary" />
                Vista previa
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="relative overflow-hidden rounded-xl border border-border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Vista previa del cupón"
                  className="h-auto w-full"
                />
              </div>
            </CardContent>
          </Card>

          {/* Action Buttons — solo visible en lg+ (desktop/tablet wide) */}
          <div className="hidden lg:block">
            {savedCouponId ? (
              <Card className="border-border">
                <CardContent className="space-y-4 p-4 sm:p-6">
                  <Button className="w-full gap-2" variant="outline" onClick={handleDownload}>
                    <Download className="h-4 w-4" />
                    Descargar cupón
                  </Button>
                  <div className="grid grid-cols-2 gap-3">
                    <Button onClick={handleWhatsApp} className="gap-2">
                      <MessageCircle className="h-4 w-4" />
                      Enviar por WhatsApp
                    </Button>
                    <Button variant="secondary" onClick={handleCopyLink} className="gap-2">
                      {copied ? (
                        <>
                          <Check className="h-4 w-4" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          Copiar link
                        </>
                      )}
                    </Button>
                  </div>
                  <Button variant="outline" className="w-full" asChild>
                    <Link href="/dashboard/mis-cupones">Ir a Mis cupones</Link>
                  </Button>
                  <Button
                    variant="ghost"
                    className="w-full gap-2"
                    onClick={() => router.push(`/dashboard/${savedCouponId}/canjes`)}
                  >
                    <QrCode className="h-4 w-4" />
                    Configurar validador
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card className="border-border">
                <CardContent className="space-y-4 p-4 sm:p-6">
                  <Button
                    className="w-full gap-2"
                    onClick={() => handleSave(false)}
                    disabled={isSaving || !title || !couponCode || !businessName}
                  >
                    {isSaving ? "Guardando..." : "Guardar borrador"}
                  </Button>
                  <Button
                    variant="secondary"
                    className="w-full gap-2"
                    onClick={() => handleSave(true)}
                    disabled={isSaving || !title || !couponCode || !businessName}
                  >
                    <Globe className="h-4 w-4" />
                    Publicar en cuponera
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>
        </div>

        {/* Personalize Section */}
        <div className="space-y-6">
          <Card className="border-border">
            <CardHeader>
              <CardTitle className="text-lg">Personaliza tu cupón</CardTitle>
            </CardHeader>
            <CardContent>
              {error && (
                <div className="mb-4 flex items-center gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>
                    {error}
                    {error.includes("Límite del plan") && (
                      <>
                        {" "}
                        <Link href="/precios" className="underline underline-offset-2">
                          Ver planes
                        </Link>
                      </>
                    )}
                  </span>
                </div>
              )}
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="coupon-business-logo">Logo del negocio</FieldLabel>
                  <div className="flex items-center gap-3">
                    {logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={logoUrl}
                        alt="Logo"
                        className="h-12 w-12 rounded-full border border-border object-cover"
                      />
                    ) : null}
                    <Input
                      id="coupon-business-logo"
                      name="business_logo"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                      onChange={handleLogoChange}
                      disabled={uploading || !limits.logo}
                    />
                  </div>
                  {!limits.logo && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      El logo es parte del plan Pro.{" "}
                      <Link href="/precios" className="font-medium text-primary hover:underline">
                        Ver planes
                      </Link>
                    </p>
                  )}
                  {uploading && (
                    <p className="mt-1 text-xs text-muted-foreground">Subiendo logo…</p>
                  )}
                </Field>
                <Field>
                  <FieldLabel htmlFor="coupon-title">Título del cupón</FieldLabel>
                  <Input
                    id="coupon-title"
                    name="title"
                    placeholder="Ej: Descuento de Verano"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </Field>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="coupon-discount">Descuento (%)</FieldLabel>
                    <Input
                      id="coupon-discount"
                      name="discount_percentage"
                      type="number"
                      min="1"
                      max="100"
                      value={discountPercentage}
                      onChange={(e) => setDiscountPercentage(e.target.value)}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="coupon-code">Código</FieldLabel>
                    <div className="flex gap-2">
                      <Input
                        id="coupon-code"
                        name="coupon_code"
                        placeholder="VERANO50"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                        className="font-mono"
                      />
                      <Button variant="outline" size="icon" onClick={generateCode} title="Generar código">
                        <Sparkles className="h-4 w-4" />
                      </Button>
                    </div>
                  </Field>
                </div>
                <Field>
                  <FieldLabel htmlFor="coupon-business-name">Nombre del negocio</FieldLabel>
                  <Input
                    id="coupon-business-name"
                    name="business_name"
                    placeholder="Mi Tienda"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="coupon-description">
                    Descripción{" "}
                    <span className="font-normal text-muted-foreground">(opcional)</span>
                  </FieldLabel>
                  <Textarea
                    id="coupon-description"
                    name="description"
                    rows={2}
                    maxLength={500}
                    placeholder="Describe el producto o beneficio del cupón"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="coupon-conditions">
                    Condiciones{" "}
                    <span className="font-normal text-muted-foreground">(opcional)</span>
                  </FieldLabel>
                  <Textarea
                    id="coupon-conditions"
                    name="conditions"
                    rows={2}
                    maxLength={500}
                    placeholder="Ej: Válido en tienda física y online, sujeto a stock disponible."
                    value={conditions}
                    onChange={(e) => setConditions(e.target.value)}
                  />
                </Field>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="coupon-redemption-period">Política de canje</FieldLabel>
                    <Select
                      value={loyaltyEnabled ? "unlimited" : redemptionPeriod}
                      onValueChange={setRedemptionPeriod}
                      disabled={loyaltyEnabled}
                    >
                      <SelectTrigger id="coupon-redemption-period" name="redemption_period">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="once">Canje único</SelectItem>
                        <SelectItem value="monthly">1 canje por mes</SelectItem>
                        <SelectItem value="weekly">1 canje por semana</SelectItem>
                        <SelectItem value="daily">1 canje por día</SelectItem>
                        <SelectItem value="unlimited">Sin límite</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="coupon-expires-at">
                      Vence el{" "}
                      <span className="font-normal text-muted-foreground">(opcional)</span>
                    </FieldLabel>
                    <Input
                      id="coupon-expires-at"
                      name="expires_campaign_at"
                      type="date"
                      value={expiresAt}
                      min={new Date().toISOString().split("T")[0]}
                      onChange={(e) => setExpiresAt(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="coupon-max-redemptions">
                      Límite de canjes{" "}
                      <span className="font-normal text-muted-foreground">(opcional)</span>
                    </FieldLabel>
                    <Input
                      id="coupon-max-redemptions"
                      name="max_total_redemptions"
                      type="number"
                      min="1"
                      placeholder="Sin límite"
                      value={maxRedemptions}
                      onChange={(e) => setMaxRedemptions(e.target.value)}
                    />
                  </Field>
                </div>

                {/* Tarjeta de premios (fidelizar) */}
                <div id="tarjeta-premios" className="scroll-mt-24 rounded-xl border border-border p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Gift className="h-4 w-4 text-primary" aria-hidden="true" />
                      <span className="text-sm font-medium">Tarjeta de premios</span>
                    </div>
                    <Switch
                      checked={loyaltyEnabled}
                      onCheckedChange={setLoyaltyEnabled}
                      disabled={!limits.loyalty}
                      aria-label="Activar tarjeta de premios"
                    />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Tus clientes juntan sellos y al completar la tarjeta ganan un premio.
                  </p>
                  {!limits.loyalty && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      La tarjeta de premios está incluida desde Emprendedor.{" "}
                      <Link href="/precios" className="font-medium text-primary hover:underline">
                        Ver planes
                      </Link>
                    </p>
                  )}
                  {loyaltyEnabled && (
                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Field>
                        <FieldLabel htmlFor="coupon-loyalty-goal">Sellos para el premio</FieldLabel>
                        <Input
                          id="coupon-loyalty-goal"
                          name="loyalty_goal"
                          type="number"
                          min="2"
                          max="30"
                          value={loyaltyGoal}
                          onChange={(e) => setLoyaltyGoal(e.target.value)}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="coupon-loyalty-prize">Premio</FieldLabel>
                        <Input
                          id="coupon-loyalty-prize"
                          name="loyalty_prize"
                          placeholder="Ej: 1 café gratis"
                          value={loyaltyPrize}
                          onChange={(e) => setLoyaltyPrize(e.target.value)}
                        />
                      </Field>
                    </div>
                  )}
                </div>
              </FieldGroup>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Sticky CTA bar — solo visible en mobile/tablet (<lg).
          fixed bottom-0 se mantiene en su posición incluso cuando el teclado
          virtual sube el contenido (el navegador ajusta el viewport visual, no
          el layout viewport). safe-area-inset-bottom cubre el notch del iPhone. */}
      <div className="lg:hidden">
        <div className={savedCouponId ? "h-32" : "h-20"} aria-hidden="true" /> {/* spacer para que el contenido no quede detrás */}
        <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80"
          style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          <div className="container mx-auto px-4 py-3">
            {savedCouponId ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button onClick={handleWhatsApp} className="gap-2">
                  <MessageCircle className="h-4 w-4" />
                  WhatsApp
                </Button>
                <Button variant="secondary" onClick={handleCopyLink} className="gap-2">
                  {copied ? (
                    <>
                      <Check className="h-4 w-4" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Copiar link
                    </>
                  )}
                </Button>
                <Button asChild variant="outline" className="col-span-2">
                  <Link href="/dashboard/mis-cupones">Ir a Mis cupones</Link>
                </Button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Button
                  className="flex-1 gap-2"
                  onClick={() => handleSave(false)}
                  disabled={isSaving || !title || !couponCode || !businessName}
                >
                  {isSaving ? "Guardando…" : "Guardar borrador"}
                </Button>
                <Button
                  variant="secondary"
                  className="flex-1 gap-2"
                  onClick={() => handleSave(true)}
                  disabled={isSaving || !title || !couponCode || !businessName}
                >
                  <Globe className="h-4 w-4" />
                  Publicar
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
