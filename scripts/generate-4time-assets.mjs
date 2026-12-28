/**
 * scripts/generate-4time-assets.mjs
 *
 * Piezas publicitarias reales del producto vinculado de 4Time (Jumpseller):
 * Aceite Castrol 4T Actevo 20W50 1L · SKU 079191217672 · ref. $13.500 · 15%.
 *
 * Reutiliza el renderer determinista de lib/creative/renderer.ts (Sharp + QR,
 * sin proveedor de IA) y la fotografía real del catálogo conectado.
 *
 * Uso (parámetros provistos desde la sesión MCP vigente de 4Time):
 *   PRODUCT_IMAGE_URL  URL https de la foto del catálogo
 *   PRODUCT_TITLE      título comercial del producto
 *   BUSINESS           nombre comercial (4Time Repuestos)
 *   COUPON_ID          UUID del cupón QA privado (modo borrador)
 *   PUBLIC_COUPON_ID   UUID del cupón público vigente (modo live, QR resolvible)
 *
 * Salida en docs/reports/iteration-04-assets/.
 */
import sharp from 'sharp'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { formats, render, localBackground, normalize } from '../lib/creative/renderer.ts'

const OUT = join(process.cwd(), 'docs/reports/iteration-04-assets')
mkdirSync(OUT, { recursive: true })

const imageUrl = process.env.PRODUCT_IMAGE_URL
const title = process.env.PRODUCT_TITLE
const business = process.env.BUSINESS
const couponId = process.env.COUPON_ID
const publicCouponId = process.env.PUBLIC_COUPON_ID
for (const [name, value] of Object.entries({ imageUrl, title, business, couponId, publicCouponId })) {
  if (!value) throw new Error('Falta la variable ' + name)
}

const response = await fetch(imageUrl, { redirect: 'error', signal: AbortSignal.timeout(45000) })
if (!response.ok) throw new Error('No se pudo descargar la fotografía del catálogo: HTTP ' + response.status)
const photo = await normalize(Buffer.from(await response.arrayBuffer()), 'image/jpeg')
console.log('foto del catálogo:', photo.length, 'bytes ·', imageUrl)

const baseOffer = {
  title,
  business_name: business,
  discount_percentage: 15,
  expires_campaign_at: null,
  price_text: 'Antes $13.500 → Ahora $11.475',
}

for (const [mode, id] of [['draft', couponId], ['live', publicCouponId]]) {
  const offer = { ...baseOffer, id, is_public: mode === 'live' }
  for (const [fmt, height] of Object.entries(formats)) {
    const background = await localBackground(photo, height)
    const png = await render(offer, photo, background, height, 'https://www.ecocupon.cl')
    const meta = await sharp(png).metadata()
    const file = `iteration-04-4time-${mode}-${fmt}.png`
    writeFileSync(join(OUT, file), png)
    console.log('PASS', mode, fmt, `${meta.width}x${meta.height}`, png.length, 'bytes →', file)
  }
}
console.log('Salida:', OUT)
