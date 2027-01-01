import { ConnectVisit } from "@/components/connect-visit"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import Link from "next/link"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient, warnIfNoServiceRole } from "@/lib/supabase/admin"
import { couponBackLink } from "@/lib/coupon-navigation"
import { SITE_URL } from "@/lib/site-url"
import { breadcrumbJsonLd, couponJsonLd, pageMetadata } from "@/lib/seo"
import { ArrowLeft, CalendarClock, Ticket } from "lucide-react"
import { CopyCodeButton } from "@/components/copy-code-button"
import { CouponShareButtons } from "@/components/coupon-share-buttons"
import { DashboardCouponShare } from "@/components/dashboard-coupon-share"
import { couponSharingData } from "@/lib/coupon-sharing"
import { effectivePlan, limitsFor } from "@/lib/plans"
import { LoyaltyCard } from "@/components/loyalty-card"
import { couponArtworkUrl, customArtwork, approvedCampaign } from "@/lib/coupon-artwork-url"
import { CouponArtwork } from "@/components/coupon-artwork"
import { CouponFormatProvider } from "@/components/coupon-format"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { JsonLd } from "@/components/json-ld"
import { Button } from "@/components/ui/button"
import { Gift } from "lucide-react"

// Siempre dinámico: increment_views debe ejecutarse en cada visita (no cachear)
// y el cupón debe leerse fresco de la BD.
export const dynamic = "force-dynamic"

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ canal?: string, desde?: string | string[] }>
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Sin esto, todas las páginas de cupón compartían el título del layout y el
// enlace se veía igual sin importar el negocio. Es el texto que se ve al
// pegar el cupón en WhatsApp.
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params

  if (!UUID_RE.test(id)) {
    return { title: "Cupón no encontrado" }
  }

  const reader = createAdminClient()
  const supabase = await createClient()

  const { data } = await (reader ?? supabase)
    .from("coupons")
    .select("id,title, business_name, discount_percentage, coupon_code, logo_url, generated_image_url,is_public,expires_campaign_at,loyalty_goal,loyalty_prize")
    .eq("id", id)
    .maybeSingle()

  if (!data) {
    return { title: "Cupón no encontrado" }
  }

  if (data.discount_percentage === 0 && data.loyalty_goal) return pageMetadata({ title: `Premios de ${data.business_name}`, description: `Completa ${data.loyalty_goal} sellos y gana tu premio.`, path: `/cupon/${id}`, noindex: !data.is_public })

  const title = `${data.discount_percentage}% de descuento en ${data.business_name}`
  const description = `${data.title} — cupón de ${data.business_name}, canjeable con código.`

  const ogImageParams = new URLSearchParams({
    v: "2",
    coupon: id,
    title: data.title,
    business: data.business_name,
    code: data.coupon_code,
    discount: String(data.discount_percentage),
    ...(data.logo_url ? { logo: data.logo_url } : {}),
    url: `${SITE_URL}/cupon/${id}`,
  })
  const ogImageUrl = new URL(customArtwork(data) ?? `/api/coupon-image?${ogImageParams.toString()}`, SITE_URL).toString()

  // Cupones no públicos (draft / unlisted): no indexar.
  // La página sigue siendo accesible por UUID (capability URL), pero no
  // debe aparecer en buscadores. Los cupones públicos sí se indexan.
  // Nota: en generateMetadata no podemos verificar si tiene instancias sin
  // un round-trip extra; usamos is_public como proxy conservador.
  const noindex = !data.is_public

  return pageMetadata({
    title,
    description,
    path: `/cupon/${id}`,
    image: { url: ogImageUrl, width: 800, height: 600, alt: title },
    noindex,
  })
}

export default async function CouponPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const visit = crypto.randomUUID()
  const canal = (await searchParams).canal
  const channel = typeof canal === 'string' && ['instagram','jumpseller','qr','whatsapp'].includes(canal) ? canal : 'direct'
  const back = couponBackLink((await searchParams).desde)
  const supabase = await createClient()

  if (!UUID_RE.test(id)) {
    notFound()
  }

  // El enlace directo debe funcionar también para cupones privados (es el
  // producto: compartes el link con quien quieras). Antes eso obligaba a dejar
  // la policy de SELECT en `using (true)`, que además permitía LISTAR todos los
  // cupones. La migración 0010 la acota, así que la lectura por UUID se hace
  // aquí con service role: el UUID actúa como capacidad y no hay enumeración.
  // Si no hay service key configurada, se cae al cliente normal (RLS).
  const reader = createAdminClient()

  if (!reader) {
    warnIfNoServiceRole("cupon/[id]")
  }

  const { data: coupon, error } = await (reader ?? supabase)
    .from("coupons")
    .select("id, user_id, title, description, business_name, discount_percentage, coupon_code, generated_image_url, logo_url, is_public, conditions, expires_campaign_at, redemption_period, loyalty_goal, loyalty_prize, store_discount_state")
    .eq("id", id)
    .maybeSingle()

  if (error) {
    // PGRST116 = sin filas; cualquier otro código sí es un fallo real.
    console.error("No se pudo leer el cupón:", error.message)
  }

  if (!coupon) {
    notFound()
  }

  // ── Control de acceso según visibilidad ─────────────────────────────────
  //
  // public   (is_public=true)  → acceso libre para todos
  // unlisted (is_public=false, tiene instancias de canje activas)
  //          → acceso por capability URL; ya fue distribuido, se conserva
  // draft    (is_public=false, sin instancias)
  //          → solo el dueño autenticado puede ver y activar el cupón;
  //            cualquier otro visitante recibe 404 (no revela existencia)
  //
  // Implementación:
  //   1. Si is_public=true → pasar directamente
  //   2. Si is_public=false → verificar si hay instancias (unlisted vs draft)
  //   3. Si draft → verificar sesión del visitante; si no es el dueño → notFound()

  const { data: { user } } = await supabase.auth.getUser()
  const isOwner = !!user && user.id === coupon.user_id
  let visibility: "public" | "unlisted" | "draft" = "public"

  if (!coupon.is_public) {
    // Verificar si existe al menos una instancia de canje (hace el cupón unlisted)
    let hasInstances = false
    if (reader) {
      const { count } = await reader
        .from("coupon_instances")
        .select("id", { count: "exact", head: true })
        .eq("coupon_id", coupon.id)
        .limit(1)
      hasInstances = (count ?? 0) > 0
    }

    if (hasInstances) {
      visibility = "unlisted"
    } else {
      visibility = "draft"
      // Draft: verificar que el visitante es el dueño autenticado
      if (!isOwner) {
        // No revelar existencia del cupón a usuarios no autorizados
        notFound()
      }
    }
  }

  // Incrementa vistas vía RPC SECURITY DEFINER (evita abrir UPDATE a anon).
  // La 0014 revocó el EXECUTE a anon, así que solo se cuenta con el cliente
  // admin: sin service key no hay forma de hacerlo y no se intenta.
  // Un fallo aquí no debe impedir ver el cupón.
  if (reader) {
    const { error: viewError } = await reader.rpc("increment_views", { coupon_id: id })
    if (viewError) {
      console.error("No se pudo incrementar las vistas:", viewError.message)
    }
  }

  type LinkedProduct = {
    account_id: string
    title: string
    sku: string | null
    price: number | null
    discount_price: number | null
    image_url: string | null
    permalink: string | null
  }
  let linkedProduct: LinkedProduct | null = null
  if (reader) {
    const { data: offer } = await reader
      .from("connect_offers")
      .select("connect_products(account_id, title, sku, price, discount_price, image_url, permalink)")
      .eq("coupon_id", id)
      .maybeSingle()
    const rawProduct = offer?.connect_products as unknown as LinkedProduct | LinkedProduct[] | null
    const candidate = Array.isArray(rawProduct) ? (rawProduct[0] ?? null) : rawProduct
    if (candidate) {
      const { data: account } = await reader.from("connect_accounts").select("id").eq("id", candidate.account_id).eq("owner_id", coupon.user_id).eq("provider", "jumpseller").maybeSingle()
      if (account) linkedProduct = candidate
    }
  }

  const isExpired =
    coupon.expires_campaign_at ? new Date() > new Date(coupon.expires_campaign_at) : false

  if (coupon.discount_percentage === 0 && coupon.loyalty_goal) {
    return <EcoPage>
      <EcoHeader accountMode={isOwner ? "member" : "default"} />
      <main className="mx-auto max-w-lg space-y-5 px-4 py-10">
        <div className="rounded-2xl bg-[#123b31] p-7 text-white">
          <Gift className="mb-5 size-9 text-[#ccf27f]" />
          <p className="font-medium text-[#ccf27f]">{coupon.business_name}</p>
          <h1 className="mt-2 text-3xl font-bold">{coupon.title}</h1>
          <p className="mt-3">Acumula {coupon.loyalty_goal} sellos y gana:</p>
          <p className="mt-2 text-xl font-semibold">{coupon.loyalty_prize}</p>
          <div className="mt-6 grid grid-cols-5 gap-2">{Array.from({ length: coupon.loyalty_goal }, (_,i) => <div key={i} className="flex aspect-square items-center justify-center rounded-full border border-dashed border-white/50 text-sm">{i+1}</div>)}</div>
        </div>
        {coupon.description && <p className="text-sm">{coupon.description}</p>}
        {linkedProduct && <p className="rounded-lg border p-3 text-sm">Producto asociado: {linkedProduct.title}</p>}
        {isExpired ? <p role="status">Este programa finalizó.</p> : visibility === "draft" ? <p>Esta tarjeta aún no está publicada.</p> : <Button asChild size="lg" className="w-full"><Link href={`/cupon/${id}/activar?visit=${visit}`}>Quiero mi tarjeta de premios</Link></Button>}
        <Button asChild variant="outline" className="w-full"><Link href="/mis-premios">Ya tengo una tarjeta</Link></Button>
        <p className="text-sm text-muted-foreground">Muéstrale tu QR personal al encargado después de cada compra válida.</p>
      </main>
      <EcoFooter />
    </EcoPage>
  }

  // Las imágenes se generan on demand, así que ningún cupón queda sin ellas
  // aunque no tenga `generated_image_url` guardada. La horizontal es la que
  // usan los OG de WhatsApp; la vertical es el diseño de postal para estados.
  // Se sirven como rutas relativas para que el CSP (`img-src 'self'`) también
  // funcione en local; el `url` del QR sí va absoluto.
  const imageParams = new URLSearchParams({
    v: "2",
    coupon: coupon.id,
    title: coupon.title,
    business: coupon.business_name,
    code: coupon.coupon_code,
    discount: String(coupon.discount_percentage),
    ...(coupon.logo_url ? { logo: coupon.logo_url } : {}),
    url: `${SITE_URL}/cupon/${coupon.id}?canal=qr`,
  })
  const verticalParams = new URLSearchParams(imageParams)
  verticalParams.set("layout", "vertical")

  const approved = approvedCampaign(coupon)
  let productUrl: string | null = null
  if (linkedProduct?.permalink) {
    try {
      const candidate = new URL(linkedProduct.permalink)
      if (candidate.protocol === "https:" && !candidate.username && !candidate.password) productUrl = candidate.href
    } catch { /* enlace inválido: no habilitar compra */ }
  }
  const storeConfirmed = ["confirmed_in_store", "order_associated"].includes(coupon.store_discount_state ?? "")
  const checkout = !isExpired && coupon.is_public
    ? approved?.checkout ?? (storeConfirmed ? productUrl : null)
    : null
  const storePending = !!linkedProduct && !checkout
  const ownerShare = isOwner ? couponSharingData(coupon, SITE_URL) : null
  let instagramLabel: string | null = null
  if (ownerShare && reader && user) {
    const { data: profile } = await supabase.from("profiles")
      .select("plan_type,trial_ends_at,plan_ends_at").eq("id", user.id).maybeSingle()
    const plan = effectivePlan(profile?.plan_type, profile?.trial_ends_at, profile?.plan_ends_at)
    if (limitsFor(plan).instagram) {
      const { data: account } = await reader.from("connect_accounts").select("label")
        .eq("owner_id", user.id).eq("provider", "instagram").maybeSingle()
      instagramLabel = account?.label ?? null
    }
  }
  const custom = customArtwork(coupon)
  const productPhoto = linkedProduct?.image_url && /^https:\/\/[^/]+\.jumpseller\.com\//i.test(linkedProduct.image_url) ? linkedProduct.image_url : null
  const images = {
    horizontal: couponArtworkUrl(coupon),
    vertical: custom ?? `/api/coupon-image?${verticalParams.toString()}`,
  }

  const periodLabel: Record<string, string> = {
    once: "canje único por persona",
    daily: "1 canje por día",
    weekly: "1 canje por semana",
    monthly: "1 canje por mes",
    unlimited: "canjes ilimitados",
  }

  // Visibilidad ya calculada arriba en el control de acceso
  return (
    <EcoPage>
      {/* JSON-LD solo para cupones públicos; drafts/unlisted no se indexan */}
      {coupon.is_public && <JsonLd
        data={couponJsonLd({
          id: coupon.id,
          title: coupon.title,
          description: coupon.description,
          businessName: coupon.business_name,
          discount: coupon.discount_percentage,
          code: coupon.coupon_code,
          image: images.horizontal,
          expiresAt: coupon.expires_campaign_at,
          expired: isExpired,
        })}
      />}
      {coupon.is_public && <JsonLd
        data={breadcrumbJsonLd([
          { name: "Inicio", path: "/" },
          { name: "Cuponera", path: "/cuponera" },
          { name: coupon.title, path: `/cupon/${coupon.id}` },
        ])}
      />}
      <EcoHeader accountMode={isOwner ? "member" : "default"} />

      <main className="eco-section--s">
        <div className="eco-container">
          <div style={{ maxWidth: "46rem", marginInline: "auto" }}>
            <Link href={back.href} className="eco-back">
              <ArrowLeft size={16} aria-hidden="true" />
              {back.label}
            </Link>
            {/* Banner de visibilidad para cupones no públicos (hallazgo 2) */}
            {visibility === "draft" && (
              <div className="eco-note eco-note--warn" style={{ marginTop: "0.75rem", fontSize: "0.875rem" }}>
                <strong>Borrador</strong> — este cupón no está publicado.
                Solo tú puedes verlo porque estás autenticado como su propietario.{" "}
                <a href={`/dashboard/${coupon.id}`} style={{ fontWeight: 600 }}>
                  Publicar desde el panel ↗
                </a>
              </div>
            )}
            {visibility === "unlisted" && (
              <div className="eco-note" style={{ marginTop: "0.75rem", fontSize: "0.875rem" }}>
                <strong>Enlace privado</strong> — accesible solo para quien tenga este enlace.
                No aparece en la cuponera pública.
              </div>
            )}
          </div>

          <article className="eco-coupon">
            <CouponFormatProvider defaultLayout="vertical">
              <div className="eco-coupon__intro"><p>{coupon.business_name}</p><h1 className="eco-coupon__title">{coupon.title}</h1><p className="eco-coupon__offer">{coupon.discount_percentage}% de descuento</p>{!isExpired && (checkout ? <a href={checkout} className="eco-btn eco-btn--primary" target="_blank" rel="noopener noreferrer">Comprar en la tienda</a> : !storePending ? <Link href={`/cupon/${coupon.id}/activar?visit=${visit}`} className="eco-btn eco-btn--primary">Activar mi cupón</Link> : null)}</div>
              {!custom && productPhoto && <div className="eco-coupon__media eco-coupon__media--original">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={productPhoto} alt={linkedProduct?.title ?? coupon.title} /></div>}
              {custom && <CouponArtwork
                alt={`Cupón de ${coupon.business_name}: ${coupon.title}`}
                discount={coupon.discount_percentage}
                isExpired={isExpired}
                images={images}
              />}

            <div className="eco-coupon__body">
              {coupon.description && <p className="eco-coupon__desc">{coupon.description}</p>}

              {linkedProduct && (
                <div className="eco-note" style={{ display: "flex", gap: "0.875rem", alignItems: "center" }}>
                  {linkedProduct.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={linkedProduct.image_url}
                      alt={linkedProduct.title}
                      style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 10, flexShrink: 0 }}
                    />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <span className="eco-note__label">Producto asociado</span>
                    <p style={{ fontWeight: 600, marginBottom: 2 }}>{linkedProduct.title}</p>
                    {(linkedProduct.discount_price ?? linkedProduct.price) !== null && (
                      <p style={{ fontSize: "0.9rem" }}>
                        Precio referencia: $
                        {Number(linkedProduct.discount_price ?? linkedProduct.price).toLocaleString("es-CL")}
                        {linkedProduct.sku ? ` · SKU ${linkedProduct.sku}` : ""}
                      </p>
                    )}
                    {productUrl && (
                      <a
                        href={productUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: "0.85rem", fontWeight: 600 }}
                      >
                        Ver producto en tienda ↗
                      </a>
                    )}
                  </div>
                </div>
              )}

              {(coupon.expires_campaign_at || coupon.redemption_period) && (
                <div className="eco-chips">
                  {coupon.expires_campaign_at && (
                    <span className={isExpired ? "eco-chip eco-chip--warn" : "eco-chip"}>
                      <CalendarClock size={15} aria-hidden="true" />
                      {isExpired ? "Venció el " : "Válido hasta "}
                      {new Date(coupon.expires_campaign_at).toLocaleDateString("es-CL", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </span>
                  )}
                  {coupon.redemption_period && coupon.redemption_period !== "once" && (
                    <span className="eco-chip">
                      {periodLabel[coupon.redemption_period] ?? coupon.redemption_period}
                    </span>
                  )}
                </div>
              )}

              <div className="eco-coupon__code">
                <p className="eco-coupon__code-label">
                  {coupon.loyalty_goal ? "Código de la tarjeta" : "Código de descuento"}
                </p>
                <p className="eco-coupon__code-value">{coupon.coupon_code}</p>
                <p className="eco-coupon__code-hint">{checkout ? "Copia este código e ingrésalo al finalizar tu compra. La tienda valida el descuento y sus condiciones." : storePending ? "La compra con este descuento todavía no está habilitada." : "Presenta este código al momento de tu compra"}</p>
                {checkout && <CopyCodeButton code={coupon.coupon_code} />}
              </div>

              {coupon.loyalty_goal ? (
                <div style={{ marginBlock: "1.25rem" }}>
                  <LoyaltyCard
                    businessName={coupon.business_name}
                    title={coupon.title}
                    prize={coupon.loyalty_prize}
                    goal={coupon.loyalty_goal}
                    stamps={0}
                    qrData={`${SITE_URL}/cupon/${coupon.id}`}
                  />
                </div>
              ) : null}

              {coupon.conditions && (
                <div className="eco-note">
                  <span className="eco-note__label">Condiciones</span>
                  <p>{coupon.conditions}</p>
                </div>
              )}

              {!isExpired && checkout && <div className="eco-activate"><p className="eco-activate__head">Compra online con tu descuento</p><p>1. Elige tus productos. 2. Ingresa {coupon.coupon_code} al pagar. 3. La tienda comprueba si corresponde el beneficio.</p><a href={checkout} target="_blank" rel="noopener noreferrer" className="eco-btn eco-btn--primary">Comprar en la tienda</a></div>}
              {!isExpired && storePending && <div className="eco-note"><span className="eco-note__label">Descuento online pendiente</span><p>El comercio aún debe habilitar la compra con este cupón. Consulta las condiciones de la tienda.</p></div>}
              {!isExpired && !checkout && !storePending && (
                <div className="eco-activate">
                  <p className="eco-activate__head">
                    <Ticket size={20} aria-hidden="true" />
                    ¿Quieres usar este cupón?
                  </p>
                  <p>
                    Actívalo con tu nombre y lleva este código al local para canjear tu beneficio.
                  </p>
                  <Link href={`/cupon/${coupon.id}/activar?visit=${visit}`} className="eco-btn eco-btn--primary">
                    <Ticket size={18} aria-hidden="true" />
                    Obtener mi código
                  </Link>
                </div>
              )}

              <ConnectVisit coupon={coupon.id} visit={visit} channel={channel}/>
              {ownerShare ? (
                <DashboardCouponShare
                  data={ownerShare}
                  couponId={coupon.id}
                  imageUrl={coupon.generated_image_url}
                  instagramLabel={instagramLabel}
                  storeDiscountPending={!!linkedProduct && !storeConfirmed}
                />
              ) : visibility !== "draft" && !isExpired ? (
                <CouponShareButtons
                  couponId={coupon.id}
                  url={`${SITE_URL}/cupon/${coupon.id}`}
                  title={coupon.title}
                  code={coupon.coupon_code}
                  discount={coupon.discount_percentage}
                  images={images}
                />
              ) : null}
            </div>
            </CouponFormatProvider>
          </article>
        </div>
      </main>

      <EcoFooter />
    </EcoPage>
  )
}