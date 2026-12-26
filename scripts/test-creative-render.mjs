import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { formats, render, localBackground, normalize } from '../lib/creative/renderer.ts'

// Regresión de composición sin proveedor: el fondo se deriva localmente de la
// fotografía, así que la prueba corre en CI sin credenciales de IA.
const photo = await normalize(await sharp({
  create: { width: 900, height: 600, channels: 3, background: '#657688' },
}).composite([{
  input: Buffer.from('<svg width="900" height="600" xmlns="http://www.w3.org/2000/svg"><circle cx="450" cy="300" r="210" fill="#bef264"/><rect x="70" y="430" width="760" height="60" fill="#082f32"/></svg>'),
}]).png().toBuffer(), 'image/png')

const offer = {
  id: '00000000-0000-0000-0000-000000000001',
  business_name: 'EcoCupon Demo RC1',
  title: 'Oferta de prueba',
  discount_percentage: 15,
  is_public: true,
  expires_campaign_at: null,
  price_text: '$12.990',
}

const outputDir = process.env.CREATIVE_TEST_OUTPUT
if (outputDir) mkdirSync(outputDir, { recursive: true })

const modes = process.env.CREATIVE_TEST_DRAFT_ONLY === '1' ? [false] : [true, false]
for (const is_public of modes) {
  for (const [name, height] of Object.entries(formats)) {
    const base = await localBackground(photo, height)
    const output = await render({ ...offer, is_public }, photo, base, height, 'https://www.ecocupon.cl')
    const meta = await sharp(output).metadata()
    assert.equal(meta.width, 1080)
    assert.equal(meta.height, height)
    assert.equal(meta.format, 'png')
    if (outputDir) writeFileSync(`${outputDir}/iteration-02-${is_public ? 'live' : 'draft'}-${name}.png`, output)
    if (process.env.CREATIVE_TEST_OCR === '1') {
      const ocr = spawnSync('tesseract', ['stdin', 'stdout', '--psm', '11'], { input: output, encoding: 'utf8' })
      assert.equal(ocr.status, 0, ocr.stderr)
      assert.match(ocr.stdout, /EcoCupon Demo RC1/i)
      assert.match(ocr.stdout, /Oferta de prueba/i)
      assert.match(ocr.stdout, /15% de descuento/i)
      assert.match(ocr.stdout, /12\.990/i)
      if (!is_public) assert.match(ocr.stdout, /BORRADOR.*NO PUBLICAR/i)
    }
    console.log('PASS', is_public ? 'public' : 'draft', name, meta.width, meta.height, output.length)
  }
}
