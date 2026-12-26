import { test } from "node:test"
import assert from "node:assert/strict"
import sharp from "sharp"
import jsQR from "jsqr"
import { formats, render, localBackground, normalize } from "../lib/creative/renderer.ts"

/**
 * Validación funcional del QR: se decodifica la pieza final renderizada con un
 * lector real (jsQR) y se compara el contenido con el enlace de canje esperado.
 * No basta con generar el PNG ni medir dimensiones.
 */

const COUPON_ID = "00000000-0000-0000-0000-000000000001"
const SITE = "https://www.ecocupon.cl"
const EXPECTED = `${SITE}/cupon/${COUPON_ID}`

const photo = await normalize(await sharp({
  create: { width: 900, height: 600, channels: 3, background: "#657688" },
}).composite([{
  input: Buffer.from('<svg width="900" height="600" xmlns="http://www.w3.org/2000/svg"><circle cx="450" cy="300" r="210" fill="#bef264"/><rect x="70" y="430" width="760" height="60" fill="#082f32"/></svg>'),
}]).png().toBuffer(), "image/png")

const offer = {
  id: COUPON_ID,
  business_name: "EcoCupon Demo RC1",
  title: "Oferta de prueba",
  discount_percentage: 15,
  is_public: true,
  expires_campaign_at: null,
  price_text: "$12.990",
}

async function decodePiece(png) {
  // jsQR necesita ImageData RGBA; sharp entrega los píxeles crudos.
  const { data, info } = await sharp(png)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return jsQR(data, info.width, info.height)
}

test("el QR de la pieza publicada decodifica al enlace de canje", async () => {
  for (const [name, height] of Object.entries(formats)) {
    const base = await localBackground(photo, height)
    const png = await render(offer, photo, base, height, SITE)
    const result = await decodePiece(png)
    assert.ok(result, `sin QR legible en ${name}`)
    assert.equal(result.data, EXPECTED, `payload distinto en ${name}`)
  }
})

test("el borrador no contiene QR publicable", async () => {
  const height = formats.square
  const base = await localBackground(photo, height)
  const png = await render({ ...offer, is_public: false }, photo, base, height, SITE)
  const result = await decodePiece(png)
  assert.equal(result, null, "un borrador no debe llevar QR canjeable")
})
