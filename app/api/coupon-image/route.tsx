import { ImageResponse } from "next/og"
import QRCode from "qrcode"
import sharp from "sharp"
import { join } from "node:path"
import { createAdminClient } from "@/lib/supabase/admin"
import { creative } from "@/lib/creative/service"
import { approvedCampaign } from "@/lib/coupon-artwork-url"
import { isAllowedSupabaseLogoUrl } from "@/lib/security/url.mjs"

// Genera la imagen del cupón de forma determinista y gratuita (sin IA externa).
// El nuevo Fluid Compute de Vercel corre en Node.js; next/og funciona en este runtime.
export const dynamic = "force-dynamic"

const MAX_LOGO_BYTES = 5 * 1024 * 1024

// Descarga una imagen remota y la embebe como data URL para que Satori la
// renderice sin depender del fetch de imágenes remotas (evita problemas de CORS).
// Solo acepta hosts de Supabase Storage (bucket logos) y rechaza redirecciones,
// respuestas no imagen o demasiado grandes.
async function toDataUrl(url: string | null): Promise<string | null> {
  if (!url || !isAllowedSupabaseLogoUrl(url)) return null
  try {
    const res = await fetch(url, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return null
    const len = Number(res.headers.get("content-length") || 0)
    if (len > MAX_LOGO_BYTES) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.byteLength > MAX_LOGO_BYTES) return null
    const ct = res.headers.get("content-type") || "image/png"
    if (!ct.startsWith("image/")) return null
    return `data:${ct};base64,${buf.toString("base64")}`
  } catch {
    return null
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)

  const couponId = searchParams.get("coupon")
  if (couponId && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(couponId)) {
    const db = createAdminClient()
    const {data} = db ? await db.from("coupons").select("id,title,business_name,coupon_code,discount_percentage,is_public,expires_campaign_at,generated_image_url").eq("id",couponId).maybeSingle() : {data:null}
    const cover = data?.is_public && data.generated_image_url?.match(/^\/api\/creative\/(cover-photo|cover-piece)\/([0-9a-f-]{36})\/([0-9a-f]{64})$/i)
    if (cover) {
      try {
        const response = await creative(request, [cover[1],cover[2],cover[3]])
        if (response.ok) return response
      } catch { /* fallback when cover is revoked or offer changed */ }
    }
    if (data && approvedCampaign(data)) {
      try {
        const bytes = await sharp(join(process.cwd(),"public","campaigns","4time-hola4time.webp")).png().toBuffer()
        return new Response(new Uint8Array(bytes), {headers:{"Content-Type":"image/png","Cache-Control":"private, no-store"}})
      } catch { /* fallback when image asset is unavailable */ }
    }
  }
  const title = (searchParams.get("title") || "Cupón de descuento").slice(0, 60)
  const business = (searchParams.get("business") || "").slice(0, 40)
  const code = (searchParams.get("code") || "DESCUENTO").slice(0, 20)
  const discount = Math.max(
    0,
    Math.min(100, parseInt(searchParams.get("discount") || "0", 10) || 0),
  )
  const logoParam = searchParams.get("logo")
  const qrUrl = searchParams.get("url")
  const isVertical = searchParams.get("layout") === "vertical"

  // Logo y QR se resuelven antes de renderizar (data URLs).
  const logoDataUrl = await toDataUrl(logoParam)
  let qrDataUrl: string | null = null
  if (qrUrl) {
    try {
      qrDataUrl = await QRCode.toDataURL(qrUrl, {
        margin: 4,
        width: 300,
        color: { dark: "#151F2C", light: "#FFFFFF" },
      })
    } catch {
      qrDataUrl = null
    }
  }

  // Ticket RC1: no external image provider, no change to redemption or QR target.
  const ink = "#18283C"
  const paper = "#FFFFFF"
  const coral = "#F2F4F6"
  const muted = "#516070"
  const rule = "#D7C9BC"
  const titleSize = title.length > 42 ? 30 : title.length > 26 ? 36 : 43
  const codeSize = code.length > 14 ? 17 : code.length > 9 ? 22 : 28
  const businessSize = business.length > 28 ? 20 : 25
  const headers = { "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800" }
  const brand = (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      {logoDataUrl ? <img src={logoDataUrl} alt="" width={60} height={60} style={{ objectFit: "contain", background: "#FFFFFF", borderRadius: 12 }} /> :
        <div style={{ display: "flex", width: 58, height: 58, background: paper, color: ink, alignItems: "center", justifyContent: "center", borderRadius: 14, fontWeight: 800, fontSize: 30 }}>{(business || "E").charAt(0).toUpperCase()}</div>}
      <div style={{ display: "flex", flexDirection: "column", maxWidth: isVertical ? 570 : 350 }}>
        <div style={{ display: "flex", fontSize: businessSize, fontWeight: 700, color: ink }}>{business || "EcoCupon.cl"}</div>
        <div style={{ display: "flex", color: muted, fontSize: 17 }}>Promoción digital</div>
      </div>
    </div>
  )
  const offer = (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, justifyContent: "center" }}>
      <div style={{ display: "flex", color: ink, fontSize: isVertical ? 146 : 116, fontWeight: 800, lineHeight: 1, letterSpacing: -6 }}>{discount}%</div>
      <div style={{ display: "flex", color: ink, fontSize: 25, fontWeight: 600 }}>DE DESCUENTO</div>
      <div style={{ display: "flex", color: ink, fontSize: isVertical ? titleSize + 5 : titleSize, fontWeight: 700, lineHeight: 1.15, marginTop: 14, maxWidth: isVertical ? 650 : 430 }}>{title}</div>
    </div>
  )
  const qr = qrDataUrl ? <div style={{ display: "flex", background: "#FFFFFF", padding: 5, borderRadius: 14 }}><img src={qrDataUrl} alt="" width={isVertical ? 200 : 164} height={isVertical ? 200 : 164} /></div> : null
  const stub = (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", alignItems: isVertical ? "flex-start" : "center", gap: 9, flex: 1 }}>
      <div style={{ display: "flex", color: muted, fontSize: 16 }}>CÓDIGO DE LA OFERTA</div>
      <div style={{ display: "flex", color: ink, fontWeight: 800, fontSize: codeSize, letterSpacing: 1, maxWidth: isVertical ? 420 : 210, overflowWrap: "anywhere" }}>{code}</div>
      <div style={{ display: "flex", color: ink, fontSize: 18, textAlign: isVertical ? "left" : "center" }}>{qrDataUrl ? "Escanea para abrir tu cupón" : "Consulta las condiciones de la oferta"}</div>
      <div style={{ display: "flex", color: muted, fontSize: 14 }}>EcoCupon.cl</div>
    </div>
  )

  if (isVertical) return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: ink, padding: 30, flexDirection: "column" }}>
      <div style={{ display: "flex", flex: 1, background: paper, borderRadius: 24, flexDirection: "column", overflow: "hidden" }}>
        <div style={{ display: "flex", padding: "30px 36px", background: paper }}>{brand}</div>
        <div style={{ display: "flex", flex: 1, background: coral, padding: "30px 42px" }}>{offer}</div>
        <div style={{ display: "flex", flexDirection: "row", minHeight: 266, gap: 24, alignItems: "center", padding: "26px 36px", background: paper, borderTop: "2px dashed " + rule }}>{qr}{stub}</div>
      </div>
    </div>, { width: 800, height: 1200, headers }
  )

  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: ink, padding: 22 }}>
      <div style={{ display: "flex", width: "100%", height: "100%", background: paper, borderRadius: 24, overflow: "hidden" }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ display: "flex", padding: "25px 27px" }}>{brand}</div>
          <div style={{ display: "flex", flex: 1, padding: "22px 30px", background: coral }}>{offer}</div>
        </div>
        <div style={{ display: "flex", width: 248, padding: "26px 18px", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 20, borderLeft: "2px dashed " + rule, background: paper }}>{qr}{stub}</div>
      </div>
    </div>, { width: 800, height: 600, headers }
  )
}
