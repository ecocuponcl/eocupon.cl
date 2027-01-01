"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Gift, Plus, ScanLine, Smartphone, ShoppingBag, Copy, ExternalLink, Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { createRewardsCard } from "@/app/dashboard/tarjeta-premios/actions"
import { RewardsNfcTag } from "@/components/rewards-nfc-tag"
import { SITE_URL } from "@/lib/site-url"
import type { PlanType } from "@/lib/plans"

type RewardsCard = { id: string; title: string; business_name: string; loyalty_goal: number | null; loyalty_prize: string | null; is_public: boolean; expires_campaign_at: string | null; description: string | null; discount_percentage: number }
type Product = { id: string; title: string; sku: string | null }

export function RewardsManager({ cards, businessName, plan, canCreate, canLink, loadError, databaseReady }: {
  cards: RewardsCard[]; businessName: string; plan: PlanType; canCreate: boolean; canLink: boolean; loadError: boolean; databaseReady: boolean
}) {
  const router = useRouter()
  const [title, setTitle] = useState("")
  const [business, setBusiness] = useState(businessName)
  const [goal, setGoal] = useState("9")
  const [prize, setPrize] = useState("")
  const [description, setDescription] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const [store, setStore] = useState<string | null>(null)
  const [catalogError, setCatalogError] = useState(false)
  const [catalogLoading, setCatalogLoading] = useState(canLink)
  const [products, setProducts] = useState<Product[]>([])
  const [search, setSearch] = useState("")
  const [linked, setLinked] = useState<Record<string, string>>({})
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [linking, setLinking] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  useEffect(() => {
    if (!canLink) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/connect/status?page=0&q=" + encodeURIComponent(search), { cache: "no-store", signal: controller.signal })
        if (!res.ok) throw new Error()
        const data = await res.json()
        if (controller.signal.aborted) return
        const account = data.accounts?.find((a: { provider: string; label?: string }) => a.provider === "jumpseller" && a.label)
        setStore(account?.label ?? null)
        setProducts(Array.isArray(data.products) ? data.products : [])
        setLinked(Object.fromEntries((data.offers ?? []).map((o: { coupon_id: string; product_id: string }) => [o.coupon_id, o.product_id])))
        setCatalogError(false)
      } catch { if (!controller.signal.aborted) setCatalogError(true) }
      finally { if (!controller.signal.aborted) setCatalogLoading(false) }
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [canLink, search])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (saving || !databaseReady || !canCreate) return
    setSaving(true); setError(""); setStatus("")
    try {
      const result = await createRewardsCard({ title, business, goal: Number(goal), prize, description })
      if (!result.id) { setError(result.error || "No se pudo guardar."); return }
      setTitle(""); setPrize(""); setDescription("")
      setStatus("Tarjeta publicada. Comparte el QR de inscripción con tus clientes.")
      router.refresh()
    } catch { setError("No se pudo guardar. Revisa la conexión.") }
    finally { setSaving(false) }
  }

  async function link(cardId: string) {
    const product = selected[cardId]
    if (!product || linking || !canLink) return
    setLinking(cardId); setError(""); setStatus("")
    try {
      const res = await fetch("/api/connect/jumpseller/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ coupon: cardId, product }) })
      if (!res.ok) throw new Error()
      setLinked(prev => ({ ...prev, [cardId]: product }))
      setStatus("Producto vinculado. Los sellos se confirman desde el validador.")
    } catch { setError("No pudimos vincular ese producto. Revisa tu conexión y plan.") }
    finally { setLinking(null) }
  }

  async function copy(id: string, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(id) }
    catch { setError("No se pudo copiar; abre el enlace y cópialo desde el navegador.") }
  }

  const safeGoal = Math.max(2, Math.min(30, Math.floor(Number(goal)) || 9))
  return <div className="space-y-7">
    <header className="rounded-2xl bg-[#123b31] p-6 text-white sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><div className="mb-3 flex items-center gap-2 text-sm font-medium text-[#ccf27f]"><Gift className="size-5" /> Fidelización</div>
          <h1 className="text-3xl font-bold">Tarjeta de premios</h1>
          <p className="mt-2 max-w-xl text-white/80">Cada compra cuenta. Crea tu programa de sellos, registra visitas y entrega premios a tus clientes.</p>
        </div>
        <Button asChild className="bg-[#ccf27f] text-[#123b31] hover:bg-[#e1f5b4]"><a href="#crear-tarjeta"><Plus className="size-4" /> Crear tarjeta</a></Button>
      </div>
    </header>

    <div className="grid gap-3 sm:grid-cols-3">
      <Card><CardContent className="flex gap-3 p-4"><Gift className="size-5 text-primary" /><div><p className="text-2xl font-bold">{cards.length}</p><p className="text-sm text-muted-foreground">Programas de premios</p></div></CardContent></Card>
      <Card><CardContent className="flex gap-3 p-4"><Smartphone className="size-5 text-primary" /><div><p className="font-semibold">QR en el celular</p><p className="text-sm text-muted-foreground">Sin app obligatoria para el cliente.</p></div></CardContent></Card>
      <Card><CardContent className="flex gap-3 p-4"><ShoppingBag className="size-5 text-primary" /><div><p className="font-semibold">{canLink ? "Ecommerce habilitado" : "Comercio independiente"}</p><p className="text-sm text-muted-foreground">{canLink ? "Catálogo opcional de Jumpseller" : "Sin necesidad de tienda online"}</p></div></CardContent></Card>
    </div>

    {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {status && <p role="status" className="rounded-lg bg-primary/10 p-3 text-sm font-medium">{status}</p>}
    {canCreate && !databaseReady && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">La publicación de tarjetas nuevas está pendiente de activación. Tus programas existentes siguen disponibles.</p>}
    {loadError && <p role="alert" className="text-destructive">No pudimos cargar tus tarjetas. Recarga antes de crear otra.</p>}

    <section id="crear-tarjeta" className="scroll-mt-24">
      <h2 className="mb-3 text-xl font-bold">Configura tu programa</h2>
      {!canCreate ? <Card><CardContent className="space-y-3 p-5"><p>El plan actual no permite crear tarjetas nuevas. El programa está incluido en Emprendedor y Ecommerce.</p><Button asChild><Link href="/dashboard/cuenta">Ver mi plan</Link></Button></CardContent></Card> :
        <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
          <Card><CardContent className="p-5">
            <form onSubmit={save} className="space-y-4">
              <label className="block space-y-1 text-sm font-medium">Nombre del programa<Input required maxLength={60} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Club de clientes" /></label>
              <label className="block space-y-1 text-sm font-medium">Nombre del negocio<Input required maxLength={100} value={business} onChange={e=>setBusiness(e.target.value)} /></label>
              <label className="block space-y-1 text-sm font-medium">Compras o visitas necesarias<Input required type="number" min={2} max={30} step={1} value={goal} onChange={e=>setGoal(e.target.value)} /></label>
              <label className="block space-y-1 text-sm font-medium">Premio al completar<Input required maxLength={160} value={prize} onChange={e=>setPrize(e.target.value)} placeholder="Ej.: un café de regalo" /></label>
              <label className="block space-y-1 text-sm font-medium">Reglas de participación (opcional)<Textarea maxLength={500} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Ej.: un sello por compra pagada" /></label>
              <p className="text-xs text-muted-foreground">Se publica un enlace de inscripción. No se aplica un descuento automático a las ventas.</p>
              <Button type="submit" disabled={saving || loadError || !databaseReady} className="w-full">{saving ? "Publicando…" : "Publicar tarjeta de premios"}</Button>
            </form>
          </CardContent></Card>
          <div className="rounded-2xl border bg-card p-5 shadow-sm">
            <p className="mb-3 text-xs font-medium text-muted-foreground">Vista previa de la tarjeta</p>
            <div className="rounded-xl bg-[#123b31] p-5 text-white">
              <Gift className="mb-4 size-7 text-[#ccf27f]" />
              <p className="text-xs text-[#ccf27f]">{business || "Tu negocio"}</p>
              <h3 className="text-xl font-bold">{title || "Club de premios"}</h3>
              <p className="mt-2 text-sm text-white/85">{prize || "Tu próximo premio"}</p>
              <div className="my-5 grid grid-cols-5 gap-2">{Array.from({length: safeGoal}, (_,i)=><div key={i} className="flex aspect-square items-center justify-center rounded-full border border-dashed border-white/50 text-xs">{i+1}</div>)}</div>
              <p className="text-sm text-[#ccf27f]">0 de {safeGoal} sellos</p>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">El cliente recibe un QR personal al inscribirse. El QR de inscripción no sirve para sumar sellos.</p>
          </div>
        </div>}
    </section>

    <section className="space-y-3">
      <h2 className="text-xl font-bold">Mis tarjetas de premios</h2>
      {!loadError && cards.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Todavía no tienes programas de premios.</p>}
      {canLink && <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
        {catalogLoading ? <p className="text-sm">Consultando catálogo…</p> : catalogError ? <p className="text-sm">No pudimos consultar Jumpseller. Puedes usar las tarjetas sin tienda.</p> : store ? <><span className="text-sm font-medium">Catálogo: {store}</span><Input className="max-w-xs" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar producto por nombre o SKU" /></> : <Button asChild variant="outline"><Link href="/integraciones?onboarding=jumpseller#comercios">Conectar Jumpseller</Link></Button>}
      </div>}
      {!canLink && plan === "pro" && <p className="text-sm text-muted-foreground">Puedes usar el QR sin ecommerce. Para vincular productos del catálogo, activa el <Link href="/dashboard/cuenta" className="underline">plan Ecommerce</Link>.</p>}
      {cards.map(card => {
        const publicUrl = SITE_URL + "/cupon/" + card.id
        const available = card.is_public && (!card.expires_campaign_at || Date.parse(card.expires_campaign_at) > Date.now())
        return <Card key={card.id}><CardContent className="grid gap-4 p-5 sm:grid-cols-[1fr_auto]">
          <div className="space-y-3">
            <div><h3 className="text-lg font-bold">{card.title}</h3><p className="text-sm text-muted-foreground">{card.loyalty_goal} sellos · {card.loyalty_prize || "Premio por definir"} · {available ? "Inscripción abierta" : "Inscripción no abierta"}</p></div>
            <div className="flex flex-wrap gap-2">
              <Button asChild><Link href={`/dashboard/${card.id}/validar`}><ScanLine className="size-4" /> Escanear y sellar</Link></Button>
              <Button asChild variant="outline"><Link href={`/dashboard/${card.id}/canjes`}>Ver actividad</Link></Button>
              <Button asChild variant="outline"><Link href={`/cupon/${card.id}`}><ExternalLink className="size-4" /> Ver inscripción</Link></Button>
              {available && <Button variant="outline" onClick={()=>copy(card.id,publicUrl)}>{copied===card.id?<Check className="size-4"/>:<Copy className="size-4"/>} {copied===card.id?"Copiado":"Copiar enlace"}</Button>}
            </div>
            {canLink && store && <div className="space-y-2 rounded-lg bg-muted/50 p-3 text-sm">
              <p className="font-medium">{linked[card.id] ? "Producto vinculado" : "Vinculación opcional a un producto"}</p>
              <div className="flex flex-wrap gap-2">
                <select aria-label={`Producto para ${card.title}`} className="min-w-0 flex-1 rounded-md border bg-background p-2" value={selected[card.id] ?? ""} onChange={e=>setSelected(prev=>({...prev,[card.id]:e.target.value}))}>
                  <option value="">Seleccionar producto</option>{products.map(p=><option key={p.id} value={p.id}>{p.title}{p.sku ? " · "+p.sku : ""}</option>)}
                </select>
                <Button size="sm" disabled={!selected[card.id] || linking!==null} onClick={()=>link(card.id)}>Vincular</Button>
              </div>
              <p className="text-xs text-muted-foreground">Verifica la compra en la tienda y confirma el sello. La vinculación no acredita pedidos automáticamente.</p>
            </div>}
            {available && <RewardsNfcTag enrollmentUrl={publicUrl} />}
          </div>
          {available && <div className="flex flex-col items-center gap-1 rounded-lg border bg-white p-2 sm:self-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img width={128} height={128} src={`/api/qr?data=${encodeURIComponent(publicUrl)}`} alt="QR de inscripción al programa" />
            <p className="text-center text-xs text-gray-700">QR de inscripción</p>
          </div>}
        </CardContent></Card>
      })}
    </section>
    <p className="text-sm text-muted-foreground">En el local, verifica la compra, escanea la tarjeta personal y confirma el sello. Entrega el premio cuando la tarjeta esté completa.</p>
  </div>
}
