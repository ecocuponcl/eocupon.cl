import sharp from "sharp"
import QRCode from "qrcode"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { assertPublicHttpsUrl } from "../security/url.mjs"

// Keep brand colors valid and dark enough for white text.
function safeAccent(accent: string) {
  if (!/^#[0-9a-f]{6}$/i.test(accent)) return "#18283c"
  const rgb = [1,3,5].map(i => parseInt(accent.slice(i,i+2),16))
  const linear = (c:number) => c/255 <= .04045 ? c/255/12.92 : Math.pow((c/255+.055)/1.055,2.4)
  while (.2126*linear(rgb[0])+.7152*linear(rgb[1])+.0722*linear(rgb[2]) > .18) {
    for(let i=0;i<3;i++) rgb[i] = Math.floor(rgb[i]*.9)
  }
  return "#"+rgb.map(v=>v.toString(16).padStart(2,"0")).join("")
}
export const formats = { square: 1080, feed: 1350, story: 1920 }
export type Offer = {
  id: string
  business_name: string
  title: string | null
  discount_percentage: number
  is_public: boolean
  expires_campaign_at: string | null
  /** Precio de referencia del producto promocionado, cuando existe. */
  price_text?: string | null
}
export const hash = (value: string) => createHash("sha256").update(value).digest("hex")
export const fingerprint = (offer: Offer) =>
  hash(JSON.stringify(offer, Object.keys(offer).sort()))
export function publishable(offer: Offer) {
  return offer.is_public && (!offer.expires_campaign_at ||
    Date.parse(offer.expires_campaign_at) > Date.now())
}

export async function normalize(input: Buffer, mime: string) {
  const image = sharp(input, { limitInputPixels: 24000000 })
  const meta = await image.metadata()
  if (!["jpeg","png","webp"].includes(meta.format) ||
    mime !== "image/" + meta.format || (meta.pages ?? 1) > 1) throw Error("invalid")
  return image.rotate().resize(1600,1600,{fit:"inside",withoutEnlargement:true}).png().toBuffer()
}

// Backdrop local derivado de la propia fotografía del producto: recorte,
// desenfoque y un velo esmeralda. Determinista y sin llamadas externas.
export async function localBackground(photo: Buffer, height: number, accent = "#18283c") {
  const canvas = await sharp(photo)
    .resize(1080, height, { fit: "cover", position: "attention" })
    .blur(24)
    .modulate({ brightness: 0.72, saturation: 1.08 })
    .png()
    .toBuffer()
  const veil = Buffer.from(`<svg width="1080" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="top" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${safeAccent(accent)}" stop-opacity="0.92"/>
        <stop offset="1" stop-color="${safeAccent(accent)}" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="bottom" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stop-color="${safeAccent(accent)}" stop-opacity="0.96"/>
        <stop offset="1" stop-color="${safeAccent(accent)}" stop-opacity="0.1"/>
      </linearGradient>
      <radialGradient id="halo" cx="0.5" cy="0.42" r="0.65">
        <stop offset="0" stop-color="${safeAccent(accent)}" stop-opacity="0.28"/>
        <stop offset="1" stop-color="${safeAccent(accent)}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="1080" height="${Math.round(height * 0.42)}" fill="url(#top)"/>
    <rect y="${height - Math.round(height * 0.46)}" width="1080" height="${Math.round(height * 0.46)}" fill="url(#bottom)"/>
    <rect width="1080" height="${height}" fill="url(#halo)"/>
  </svg>`)
  return sharp(canvas).composite([{ input: veil, left: 0, top: 0 }]).png().toBuffer()
}

// Fondo generado por el proveedor de pago. Solo se invoca cuando el comercio
// elige expresamente la modalidad de pago: nunca como paso implícito.
export async function aiBackground(id: string, accent = "#18283c") {
  const urlValue = process.env.CREATIVE_PROVIDER_URL
  const key = process.env.CREATIVE_PROVIDER_KEY
  if (!urlValue || !key) throw Error("provider")
  const url = await assertPublicHttpsUrl(urlValue)
  const response = await fetch(url, {
    method:"POST", redirect:"error", signal:AbortSignal.timeout(45000),
    headers:{"Content-Type":"application/json","Idempotency-Key":id,
      Authorization:"Bearer " + key},
    body:JSON.stringify({prompt:"Abstract studio backdrop using brand color "+safeAccent(accent)+", subtle light rays, no objects, text or logos",size:"1024x1024"})
  })
  if (!response.ok) throw Error("provider")
  return normalize(Buffer.from(await response.arrayBuffer()),"image/png")
}

// Pango reads a bundled font file explicitly. Serverless hosts may have no
// usable system fonts; SVG generic font families can produce tofu glyphs.
const FONT_FILE = join(process.cwd(), "assets", "fonts", "DejaVuSans-Bold.ttf")

async function label(value:string, bottom:number, size:number, maxWidth=925) {
  const safe = value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
  const input = await sharp({text:{
    text: '<span foreground="#ffffff">'+safe+'</span>',
    font: "DejaVu Sans Bold "+size,
    fontfile: FONT_FILE,
    rgba: true,
  }}).png().toBuffer()
  const meta = await sharp(input).metadata()
  const scale = Math.min(1, maxWidth / meta.width)
  if (size * scale < 18) throw Error("long label")
  const fitted = scale < 1
    ? await sharp(input).resize({width:maxWidth,withoutEnlargement:true}).png().toBuffer()
    : input
  const dims = await sharp(fitted).metadata()
  return {input:fitted,left:56,top:bottom-dims.height}
}

export async function render(offer:Offer, photo:Buffer, base:Buffer, height:number, site:string, accent = "#18283c") {
  const product = await sharp(photo).resize(940,height-540,{fit:"contain",background:"white"}).png().toBuffer()
  const live = publishable(offer)
  const qr = live ? await QRCode.toBuffer(site+"/cupon/"+offer.id,{width:220,margin:4,errorCorrectionLevel:"M"}) : null
  const overlay = Buffer.from(`<svg width="1080" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="1080" height="206" fill="${safeAccent(accent)}"/>
    <rect y="${height-260}" width="1080" height="260" fill="${safeAccent(accent)}"/>
  </svg>`)
  const price = typeof offer.price_text === "string" && offer.price_text.trim()
    ? offer.price_text.trim().slice(0,40) : null
  const labels = await Promise.all([
    label(offer.business_name,78,48),
    label(offer.title || "Oferta especial",price ? 132 : 157,64),
    ...(price ? [label(price,182,44)] : []),
    label(offer.discount_percentage+"% de descuento",height-114,132,live ? 740 : 925),
    label(live ? "Escanea el QR y canjea tu cupón" : "BORRADOR · NO PUBLICAR",height-50,36,live ? 740 : 925),
  ])
  return sharp(base).resize(1080,height).composite([
    {input:product,left:70,top:242},{input:overlay,left:0,top:0},
    ...labels,
    ...(qr ? [{input:qr,left:828,top:height-254}] : [])
  ]).png().toBuffer()
}
