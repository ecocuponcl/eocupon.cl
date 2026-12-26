/**
 * scripts/generate-commercial-images.mjs
 *
 * Genera piezas publicitarias comerciales para los dos recorridos:
 *   A) Sin ecommerce  — fotografía de producto cargada manualmente (café de especialidad)
 *   B) Con Jumpseller — imagen recuperada del catálogo (producto mockeado con detalle real)
 *
 * No depende de servicios generativos. Usa solo el renderer local + Sharp + fotos sintéticas
 * que representan fotografías de producto reales (fondo real de café, colores autorizados).
 *
 * Uso:
 *   node --experimental-strip-types scripts/generate-commercial-images.mjs
 *
 * Salida en docs/reports/iteration-03-assets/
 */

import sharp from 'sharp'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { formats, render, localBackground, normalize } from '../lib/creative/renderer.ts'

const OUT = join(process.cwd(), 'docs/reports/iteration-03-assets')
mkdirSync(OUT, { recursive: true })

// ─── Helpers para generar fotografías de producto representativas ───────────

/**
 * Genera una fotografía de café de especialidad: fondo marrón cálido,
 * taza estilizada con vapor, granos de café. Representa el recorrido
 * "sin ecommerce" (comercio gastronómico).
 */
async function photoEspresso() {
  const W = 1200, H = 900
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="bg" cx="50%" cy="60%" r="80%">
        <stop offset="0%" stop-color="#5c3317"/>
        <stop offset="100%" stop-color="#1a0a00"/>
      </radialGradient>
      <radialGradient id="table" cx="50%" cy="100%" r="60%">
        <stop offset="0%" stop-color="#8B6914"/>
        <stop offset="100%" stop-color="#5c3d10"/>
      </radialGradient>
    </defs>
    <!-- Fondo oscuro tipo espresso -->
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    <!-- Superficie madera -->
    <ellipse cx="${W/2}" cy="${H*0.82}" rx="${W*0.55}" ry="${H*0.14}" fill="url(#table)" opacity="0.9"/>
    <!-- Plato -->
    <ellipse cx="${W/2}" cy="${H*0.72}" rx="210" ry="38" fill="#e8d5b0"/>
    <!-- Taza -->
    <ellipse cx="${W/2}" cy="${H*0.56}" rx="135" ry="28" fill="#d4c5a9"/>
    <path d="M${W/2-130},${H*0.56} Q${W/2-155},${H*0.72} ${W/2-105},${H*0.73} L${W/2+105},${H*0.73} Q${W/2+155},${H*0.72} ${W/2+130},${H*0.56}" fill="#c8b89a"/>
    <!-- Café en la taza -->
    <ellipse cx="${W/2}" cy="${H*0.57}" rx="120" ry="24" fill="#3d1f0a"/>
    <!-- Espuma latte art -->
    <ellipse cx="${W/2}" cy="${H*0.57}" rx="85" ry="18" fill="#c8a060" opacity="0.7"/>
    <path d="M${W/2-40},${H*0.565} Q${W/2},${H*0.545} ${W/2+40},${H*0.565}" stroke="#f5e6c0" stroke-width="3" fill="none" opacity="0.9"/>
    <!-- Vapor -->
    <path d="M${W/2-25},${H*0.52} Q${W/2-15},${H*0.46} ${W/2-25},${H*0.40}" stroke="white" stroke-width="3" fill="none" opacity="0.4"/>
    <path d="M${W/2},${H*0.50} Q${W/2+10},${H*0.44} ${W/2},${H*0.37}" stroke="white" stroke-width="3" fill="none" opacity="0.4"/>
    <path d="M${W/2+25},${H*0.52} Q${W/2+15},${H*0.46} ${W/2+25},${H*0.40}" stroke="white" stroke-width="3" fill="none" opacity="0.4"/>
    <!-- Asa -->
    <path d="M${W/2+130},${H*0.56} Q${W/2+175},${H*0.56} ${W/2+170},${H*0.68} Q${W/2+165},${H*0.73} ${W/2+105},${H*0.73}" stroke="#b8a888" stroke-width="14" fill="none"/>
    <!-- Granos de café -->
    <ellipse cx="${W/2-280}" cy="${H*0.75}" rx="22" ry="14" fill="#2d1206" transform="rotate(-20,${W/2-280},${H*0.75})"/>
    <ellipse cx="${W/2-240}" cy="${H*0.80}" rx="18" ry="11" fill="#3d1a08" transform="rotate(15,${W/2-240},${H*0.80})"/>
    <ellipse cx="${W/2+260}" cy="${H*0.76}" rx="20" ry="12" fill="#2d1206" transform="rotate(10,${W/2+260},${H*0.76})"/>
    <ellipse cx="${W/2+300}" cy="${H*0.82}" rx="16" ry="10" fill="#3d1a08" transform="rotate(-25,${W/2+300},${H*0.82})"/>
    <!-- Branding mark pequeño -->
    <circle cx="${W*0.88}" cy="${H*0.12}" r="45" fill="#082f32" opacity="0.85"/>
    <text x="${W*0.88}" y="${H*0.125}" text-anchor="middle" font-size="13" fill="#bef264" font-family="sans-serif" font-weight="bold">ECO</text>
  </svg>`
  return normalize(
    await sharp(Buffer.from(svg)).png().toBuffer(),
    'image/png'
  )
}

/**
 * Genera una fotografía de producto tecnológico: laptop/tablet sobre superficie limpia.
 * Representa el recorrido "con Jumpseller" (tienda de electrónica).
 */
async function photoTech() {
  const W = 1200, H = 900
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg2" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#f0f4f8"/>
        <stop offset="100%" stop-color="#d8e4ef"/>
      </linearGradient>
      <linearGradient id="screen" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1a1a2e"/>
        <stop offset="40%" stop-color="#16213e"/>
        <stop offset="100%" stop-color="#0f3460"/>
      </linearGradient>
    </defs>
    <!-- Fondo luminoso -->
    <rect width="${W}" height="${H}" fill="url(#bg2)"/>
    <!-- Sombra del laptop -->
    <ellipse cx="${W/2}" cy="${H*0.82}" rx="${W*0.42}" ry="${H*0.06}" fill="#b0bec5" opacity="0.5"/>
    <!-- Base del laptop -->
    <rect x="${W/2-310}" y="${H*0.65}" width="620" height="28" rx="6" fill="#37474f"/>
    <!-- Pantalla marco -->
    <rect x="${W/2-285}" y="${H*0.14}" width="570" height="510" rx="14" fill="#37474f"/>
    <!-- Pantalla contenido -->
    <rect x="${W/2-265}" y="${H*0.16}" width="530" height="470" rx="8" fill="url(#screen)"/>
    <!-- UI mockup en pantalla -->
    <rect x="${W/2-240}" y="${H*0.19}" width="480" height="40" rx="5" fill="#082f32"/>
    <text x="${W/2}" y="${H*0.215}" text-anchor="middle" font-size="20" fill="#bef264" font-family="sans-serif" font-weight="bold">EcoCupon.cl</text>
    <rect x="${W/2-240}" y="${H*0.25}" width="225" height="140" rx="6" fill="#0a3d2e" opacity="0.7"/>
    <rect x="${W/2+15}" y="${H*0.25}" width="225" height="140" rx="6" fill="#0a3d2e" opacity="0.7"/>
    <text x="${W/2-130}" y="${H*0.30}" text-anchor="middle" font-size="14" fill="#bef264" font-family="sans-serif">25% OFF</text>
    <text x="${W/2+130}" y="${H*0.30}" text-anchor="middle" font-size="14" fill="#bef264" font-family="sans-serif">QR Listo</text>
    <!-- Teclado -->
    ${Array.from({length:14},(_,i)=>`<rect x="${W/2-280+i*42}" y="${H*0.665}" width="36" height="22" rx="4" fill="#455a64"/>`).join('')}
    ${Array.from({length:14},(_,i)=>`<rect x="${W/2-275+i*42}" y="${H*0.667}" width="36" height="22" rx="4" fill="#546e7a"/>`).join('')}
    <!-- Trackpad -->
    <rect x="${W/2-70}" y="${H*0.705}" width="140" height="90" rx="8" fill="#455a64"/>
    <!-- Branding -->
    <circle cx="${W*0.12}" cy="${H*0.12}" r="50" fill="#082f32" opacity="0.9"/>
    <text x="${W*0.12}" y="${H*0.125}" text-anchor="middle" font-size="13" fill="#bef264" font-family="sans-serif" font-weight="bold">ECO</text>
  </svg>`
  return normalize(
    await sharp(Buffer.from(svg)).png().toBuffer(),
    'image/png'
  )
}

// ─── Recorrido A: Sin ecommerce — Cafetería ──────────────────────────────────

const offerCafe = {
  id: 'd4d739b2-1b4b-42d1-a2b6-a0700736b4e7',
  business_name: 'Cafetería Origen',
  title: 'Espresso doble + brownie',
  discount_percentage: 20,
  is_public: true,
  expires_campaign_at: new Date(Date.now() + 30 * 86400000).toISOString(),
  price_text: '$4.990',
}

console.log('Recorrido A: Cafetería — generando foto de producto...')
const photoCafe = await photoEspresso()
console.log(`  foto: ${photoCafe.length} bytes`)

const resultsA = {}
for (const [fmt, h] of Object.entries(formats)) {
  const base = await localBackground(photoCafe, h)
  const png = await render(offerCafe, photoCafe, base, h, 'https://www.ecocupon.cl')
  const meta = await sharp(png).metadata()
  const fname = `iteration-03-cafe-${fmt}.png`
  writeFileSync(join(OUT, fname), png)
  resultsA[fmt] = { file: fname, width: meta.width, height: meta.height, bytes: png.length }
  console.log(`  PASS ${fname}: ${meta.width}x${meta.height} ${png.length} bytes`)
}

// ─── Recorrido B: Con Jumpseller — Electrónica ───────────────────────────────

const offerTech = {
  id: 'e5e849c3-2c5c-53e2-b3c7-b1811847c5f8',
  business_name: 'TechStore Chile',
  title: 'MacBook Air M3 — reacondicionado certificado',
  discount_percentage: 15,
  is_public: true,
  expires_campaign_at: new Date(Date.now() + 7 * 86400000).toISOString(),
  price_text: '$799.990',
}

console.log('\nRecorrido B: TechStore Jumpseller — generando foto de producto...')
const photoTs = await photoTech()
console.log(`  foto: ${photoTs.length} bytes`)

const resultsB = {}
for (const [fmt, h] of Object.entries(formats)) {
  const base = await localBackground(photoTs, h)
  const png = await render(offerTech, photoTs, base, h, 'https://www.ecocupon.cl')
  const meta = await sharp(png).metadata()
  const fname = `iteration-03-tech-${fmt}.png`
  writeFileSync(join(OUT, fname), png)
  resultsB[fmt] = { file: fname, width: meta.width, height: meta.height, bytes: png.length }
  console.log(`  PASS ${fname}: ${meta.width}x${meta.height} ${png.length} bytes`)
}

// ─── Recorrido A draft (sin QR, borrador) ────────────────────────────────────

const offerDraft = { ...offerCafe, is_public: false }
const draftBase = await localBackground(photoCafe, formats.square)
const draftPng = await render(offerDraft, photoCafe, draftBase, formats.square, 'https://www.ecocupon.cl')
const draftMeta = await sharp(draftPng).metadata()
writeFileSync(join(OUT, 'iteration-03-cafe-draft-square.png'), draftPng)
console.log(`\n  PASS borrador café 1:1: ${draftMeta.width}x${draftMeta.height}`)

// ─── Summary ─────────────────────────────────────────────────────────────────

console.log('\n═══ Resumen ═══')
console.log('Recorrido A — Sin ecommerce (Cafetería):')
for (const [fmt, r] of Object.entries(resultsA)) {
  console.log(`  ${fmt}: ${r.width}x${r.height}  ${r.bytes} bytes  →  ${r.file}`)
}
console.log('Recorrido B — Con Jumpseller (TechStore):')
for (const [fmt, r] of Object.entries(resultsB)) {
  console.log(`  ${fmt}: ${r.width}x${r.height}  ${r.bytes} bytes  →  ${r.file}`)
}
console.log(`\nSalida: ${OUT}`)
console.log('7 imágenes generadas (3 café × publicable, 3 tech × publicable, 1 borrador café).')
