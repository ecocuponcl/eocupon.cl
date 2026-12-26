import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import sharp from 'sharp'
import { formats, render, background, normalize } from '../lib/creative/renderer.ts'

process.env.CREATIVE_PROVIDER = 'demo'
const photo = await normalize(await sharp({
  create: { width: 900, height: 600, channels: 3, background: '#657688' },
}).png().toBuffer(), 'image/png')
const base = await background('test')
const modes = process.env.CREATIVE_TEST_DRAFT_ONLY === '1' ? [false] : [true, false]
for (const is_public of modes) {
  for (const [name, height] of Object.entries(formats)) {
    const output = await render({
      id: '00000000-0000-0000-0000-000000000001',
      business_name: 'EcoCupon Demo RC1',
      title: 'Oferta de prueba',
      discount_percentage: 15,
      is_public,
      expires_campaign_at: null,
    }, photo, base, height, 'https://www.ecocupon.cl')
    const meta = await sharp(output).metadata()
    assert.equal(meta.width, 1080)
    assert.equal(meta.height, height)
    assert.equal(meta.format, 'png')
    if (process.env.CREATIVE_TEST_OCR === '1') {
      const ocr = spawnSync('tesseract', ['stdin', 'stdout', '--psm', '11'], { input: output, encoding: 'utf8' })
      assert.equal(ocr.status, 0, ocr.stderr)
      assert.match(ocr.stdout, /EcoCupon Demo RC1/i)
      assert.match(ocr.stdout, /Oferta de prueba/i)
      assert.match(ocr.stdout, /15% de descuento/i)
      if (!is_public) assert.match(ocr.stdout, /BORRADOR.*NO PUBLICAR/i)
    }
    console.log('PASS', is_public ? 'public' : 'draft', name, meta.width, meta.height, output.length)
  }
}
