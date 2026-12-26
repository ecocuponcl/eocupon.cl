import { test } from "node:test"
import assert from "node:assert/strict"
import sharp from "sharp"
import { render, localBackground, aiBackground, formats, normalize, publishable, fingerprint } from "../lib/creative/renderer.ts"

const offer = {
  business_name: "Taller & Sur", title: "Taladro", id: "demo",
  discount_percentage: 15, is_public: true, expires_campaign_at: null,
  price_text: "$89.990",
}

// Fotografía sintética con suficiente detalle para derivar el fondo local.
const photo = await normalize(await sharp({
  create: { width: 900, height: 600, channels: 3, background: "#657688" },
}).composite([{
  input: Buffer.from('<svg width="900" height="600" xmlns="http://www.w3.org/2000/svg"><circle cx="450" cy="300" r="200" fill="#bef264"/><rect x="80" y="420" width="740" height="60" fill="#082f32"/></svg>'),
}]).png().toBuffer(), "image/png")

test("composición automática: tres PNG desde el fondo local, sin IA", async () => {
  for (const height of Object.values(formats)) {
    const base = await localBackground(photo, height)
    const image = await sharp(await render(offer, photo, base, height, "https://example.com")).metadata()
    assert.deepEqual([image.width, image.height, image.format], [1080, height, "png"])
  }
  await assert.rejects(normalize(photo, "image/jpeg"))
})

test("el fondo local no es el verde plano del modo demo", async () => {
  const base = await sharp(await localBackground(photo, 1080)).stats()
  // Un velo degradado sobre una foto real no puede ser un color único: la
  // desviación estándar de los canales debe ser apreciable.
  assert.ok(base.channels.some(c => c.stdev > 4), "fondo con variación esperada")
})

test("la pieza pública difiere del borrador (QR y CTA presentes)", async () => {
  const height = 1080
  const base = await localBackground(photo, height)
  const renderPiece = live => render({ ...offer, is_public: live }, photo, base, height, "https://example.com")
  const live = await renderPiece(true), draft = await renderPiece(false)
  assert.notEqual(live.length, draft.length)
  const liveStats = await sharp(live).stats(), draftStats = await sharp(draft).stats()
  assert.notDeepEqual(liveStats.entropy, draftStats.entropy)
})

test("el precio se incluye cuando la promoción lo trae", async () => {
  const base = await localBackground(photo, 1080)
  const withPrice = await render({ ...offer }, photo, base, 1080, "https://example.com")
  const withoutPrice = await render({ ...offer, price_text: null }, photo, base, 1080, "https://example.com")
  assert.notEqual(withPrice.length, withoutPrice.length)
})

test("cambios comerciales invalidan el activo", () => {
  assert.notEqual(fingerprint(offer), fingerprint({ ...offer, discount_percentage: 20 }))
  assert(!publishable({ ...offer, is_public: false }))
  assert(!publishable({ ...offer, expires_campaign_at: "2020-01-01" }))
})

test("el fondo pagado solo se invoca con proveedor configurado", async () => {
  delete process.env.CREATIVE_PROVIDER_URL
  delete process.env.CREATIVE_PROVIDER_KEY
  process.env.CREATIVE_PROVIDER = "demo"
  await assert.rejects(aiBackground("test"))
})
