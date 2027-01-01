import Link from "next/link"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { CuponeraGrid } from "@/components/cuponera-grid"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { JsonLd } from "@/components/json-ld"
import { breadcrumbJsonLd, itemListJsonLd, pageMetadata } from "@/lib/seo"

export const metadata = pageMetadata({
  title: "Cuponera de descuentos",
  description:
    "Cupones de descuento vigentes de comercios chilenos, con su código y su QR. Filtra por negocio y presenta el cupón al comprar.",
  path: "/cuponera",
})

export default async function CuponeraPage() {
  const supabase = await createClient()

  // Fetch public coupons
  const { data: coupons, error: couponsError } = await supabase
    .from("coupons")
    .select("id, user_id, title, business_name, coupon_code, discount_percentage, generated_image_url, logo_url, is_public, views, shares_count, created_at, expires_campaign_at")
    .eq("is_public", true)
    .gt("discount_percentage", 0)
    .or("expires_campaign_at.is.null,expires_campaign_at.gt." + new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(50)

  if (couponsError) {
    console.error("Error al cargar la cuponera:", couponsError.message)
  }

  // Resolve only products belonging to the owners of the already public offers.
  const admin = createAdminClient()
  const photos = new Map<string,string>()
  if (admin && coupons?.length) {
    const {data: offers} = await admin.from("connect_offers").select("coupon_id,product_id").in("coupon_id",coupons.map(c=>c.id))
    const ids = [...new Set((offers ?? []).map(o=>o.product_id))]
    if (ids.length) {
      const {data: products} = await admin.from("connect_products").select("id,account_id,image_url").in("id",ids)
      const accountIds = [...new Set((products ?? []).map(p=>p.account_id))]
      const {data: accounts} = accountIds.length ? await admin.from("connect_accounts").select("id,owner_id,provider").in("id",accountIds) : {data:[]}
      for (const offer of offers ?? []) {
        const c = coupons.find(c=>c.id===offer.coupon_id)
        const p = products?.find(p=>p.id===offer.product_id)
        const a = accounts?.find(a=>a.id===p?.account_id)
        if (!c || !p?.image_url || !a || a.owner_id!==c.user_id || a.provider!=="jumpseller") continue
        try {
          const url = new URL(p.image_url)
          if (url.protocol==="https:" && url.hostname.endsWith(".jumpseller.com") && !url.username && !url.password) photos.set(c.id,url.href)
        } catch { /* No valid image; never invent a substitute. */ }
      }
    }
  }
  const publicCoupons = (coupons ?? []).map(({user_id: _owner,...c})=>{ void _owner; return {...c,product_image_url:photos.get(c.id) ?? null} })

  return (
    <EcoPage>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Inicio", path: "/" },
          { name: "Cuponera", path: "/cuponera" },
        ])}
      />
      {coupons && coupons.length > 0 && (
        <JsonLd
          data={itemListJsonLd(
            coupons.map((coupon) => ({
              name: `${coupon.business_name}: ${coupon.title}`,
              path: `/cupon/${coupon.id}`,
            })),
          )}
        />
      )}
      <EcoHeader />

      <main>
        <section className="eco-section" aria-labelledby="cuponera-title">
          <div className="eco-container">
            <div className="eco-headblock">
              <h1 id="cuponera-title" className="eco-h2">
                Cuponera de descuentos · ofertas de Chile
              </h1>
              <p className="eco-lead">
                Descubre las promociones publicadas por feriantes, emprendimientos y comercios. Abre una oferta y sigue las instrucciones del comercio para comprar o canjear.
              </p>
            </div>

            {couponsError && (
              <div className="eco-note" role="alert" style={{ marginTop: "var(--space-lg)" }}>
                <p>No pudimos cargar la cuponera. Intenta nuevamente en unos segundos.</p>
              </div>
            )}

            <div style={{ marginTop: "var(--space-2xl)" }}>
              <CuponeraGrid coupons={publicCoupons} />
            </div>
          </div>
        </section>

        <section className="eco-section--s" aria-labelledby="como-usar-title">
          <div className="eco-container">
            <div className="eco-headblock">
              <h2 id="como-usar-title" className="eco-h2">
                ¿Cómo se usa un cupón de la cuponera?
              </h2>
              <p className="eco-body">
                Cada cupón de la cuponera es un descuento publicado por un comercio chileno. No
                necesitas cuenta para verlo ni para compartirlo: abre la oferta y sigue sus instrucciones: compra en la tienda o activa el beneficio para presentarlo al comercio.
              </p>
            </div>
            <dl className="eco-dl" style={{ marginTop: "var(--space-2xl)" }}>
              <div className="eco-dl__pair">
                <dt>Elige el cupón</dt>
                <dd>Filtra por negocio y abre la oferta que te sirva.</dd>
              </div>
              <div className="eco-dl__pair">
                <dt>Compra o activa el beneficio</dt>
                <dd>En una tienda online, usa el código indicado; en una promoción con canje local, activa tu cupón y el comercio lo valida.</dd>
              </div>
              <div className="eco-dl__pair">
                <dt>Compártelo</dt>
                <dd>Mándalo por WhatsApp o descárgalo como imagen para regalarlo.</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="eco-close" aria-labelledby="cuponera-cta-title">
          <div className="eco-container eco-close__grid">
            <div className="eco-headblock">
              <h2 id="cuponera-cta-title" className="eco-h2">
                ¿Tienes un negocio?
              </h2>
              <p className="eco-close__line">
                Crea cupones de descuento y publícalos en la cuponera para alcanzar más clientes.
              </p>
            </div>
            <div>
              <Link href="/auth/registro" className="eco-btn">
                Probar 7 días
              </Link>
            </div>
          </div>
        </section>
      </main>

      <EcoFooter />
    </EcoPage>
  )
}