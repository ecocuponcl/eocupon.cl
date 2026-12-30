/**
 * lib/wallet/google.ts
 *
 * Integración con Google Wallet Loyalty Cards.
 * https://developers.google.com/wallet/retail/loyalty-cards/web
 *
 * Requisitos de producción (no incluidos en este archivo):
 *   GOOGLE_WALLET_ISSUER_ID         — ID numérico del emisor (Business Console)
 *   GOOGLE_WALLET_SERVICE_EMAIL     — email del service account de Google Cloud
 *   GOOGLE_WALLET_PRIVATE_KEY       — clave privada RSA PEM (sin saltos de línea,
 *                                     reemplazar \n reales por el literal "\\n")
 *
 * Sin esas variables el módulo devuelve { available: false }. El código de la
 * app siempre verifica `isWalletAvailable()` antes de llamar a las demás funciones.
 *
 * Modo demo:
 *   Con credenciales reales de un issuer en estado DRAFT / no aprobado, las tarjetas
 *   se emiten correctamente pero muestran "[TEST ONLY]" en el título hasta que
 *   Google otorgue publishing access. Ver:
 *   https://developers.google.com/wallet/retail/loyalty-cards/resources/onboarding
 *
 * Estructura:
 *   - LoyaltyClass  → una por cupón/programa del comercio (se crea una vez)
 *   - LoyaltyObject → una por instancia de consumidor; se actualiza tras cada sello
 *   - JWT firmado RS256 → genera el enlace "Añadir a Google Wallet"
 */

import { createSign } from "crypto"
import { SITE_URL } from "@/lib/site-url"

// ── Tipos mínimos de la API ──────────────────────────────────────────────────

export interface LoyaltyClass {
  id: string
  issuerName: string
  programName: string
  programLogo: { sourceUri: { uri: string }; contentDescription: { defaultValue: { language: string; value: string } } }
  rewardsTierLabel?: string
  rewardsTier?: string
  accountNameLabel?: string
  accountIdLabel?: string
  reviewStatus: "DRAFT" | "underReview" | "approved"
  hexBackgroundColor?: string
  homepageUri?: { uri: string; description: string }
  countryCode?: string
}

export interface LoyaltyObject {
  id: string
  classId: string
  state: "ACTIVE" | "INACTIVE" | "EXPIRED" | "COMPLETED"
  accountName?: string
  accountId?: string
  loyaltyPoints?: {
    label?: string
    balance: { int?: number; string?: string }
  }
  barcode?: { type: "QR_CODE"; value: string; alternateText?: string }
  linksModuleData?: { uris: Array<{ uri: string; description: string; id: string }> }
  textModulesData?: Array<{ header: string; body: string; id: string }>
}

export interface WalletConfig {
  issuerId: string
  serviceEmail: string
  privateKey: string
}

// ── Acceso a credenciales ────────────────────────────────────────────────────

export function getWalletConfig(): WalletConfig | null {
  const issuerId    = process.env.GOOGLE_WALLET_ISSUER_ID?.trim()
  const serviceEmail = process.env.GOOGLE_WALLET_SERVICE_EMAIL?.trim()
  // La clave privada se almacena con \n literales para sobrevivir como variable
  // de entorno; aquí los convertimos de vuelta a saltos de línea reales.
  const privateKey  = process.env.GOOGLE_WALLET_PRIVATE_KEY?.trim().replace(/\\n/g, "\n")

  if (!issuerId || !serviceEmail || !privateKey) return null
  return { issuerId, serviceEmail, privateKey }
}

export function isWalletAvailable(): boolean {
  return getWalletConfig() !== null
}

// ── Firmado JWT (RS256) ──────────────────────────────────────────────────────

/**
 * Firma un payload JWT con RS256 usando la clave privada del service account.
 * No usa ninguna librería externa: sólo Node.js crypto.
 */
export function signWalletJwt(
  payload: Record<string, unknown>,
  config: WalletConfig,
): string {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url")
  const body   = Buffer.from(JSON.stringify(payload)).toString("base64url")
  const signing = `${header}.${body}`

  const sign = createSign("RSA-SHA256")
  sign.update(signing)
  sign.end()

  const signature = sign.sign(config.privateKey, "base64url")
  return `${signing}.${signature}`
}

// ── IDs canónicos ────────────────────────────────────────────────────────────

/**
 * ID de la clase de lealtad para un cupón.
 * Formato: <issuerId>.<couponId_sin_guiones>
 * El API acepta solo: letras, números, '.', '_', '-'.
 */
export function loyaltyClassId(issuerId: string, couponId: string): string {
  return `${issuerId}.coupon_${couponId.replace(/-/g, "_")}`
}

/**
 * ID del objeto de lealtad para una instancia de consumidor.
 */
export function loyaltyObjectId(issuerId: string, instanceId: string): string {
  return `${issuerId}.instance_${instanceId.replace(/-/g, "_")}`
}

// ── Construcción de LoyaltyClass ─────────────────────────────────────────────

export interface BuildClassOptions {
  couponId: string
  businessName: string
  programName: string
  logoUrl: string | null
  prize: string | null
  goal: number
  hexColor?: string
}

export function buildLoyaltyClass(opts: BuildClassOptions, config: WalletConfig): LoyaltyClass {
  const classId = loyaltyClassId(config.issuerId, opts.couponId)
  // Si no hay logo propio, usar el icono de EcoCupon (siempre disponible).
  const logoUri = opts.logoUrl ?? `${SITE_URL}/icons/icon-512.png`

  return {
    id: classId,
    issuerName: "EcoCupon",
    programName: `${opts.businessName} — ${opts.programName}`,
    programLogo: {
      sourceUri: { uri: logoUri },
      contentDescription: {
        defaultValue: { language: "es", value: `Logo de ${opts.businessName}` },
      },
    },
    rewardsTierLabel: "Meta",
    rewardsTier: `${opts.goal} sellos`,
    accountNameLabel: "Nombre",
    accountIdLabel: "Tarjeta",
    reviewStatus: "DRAFT",
    hexBackgroundColor: opts.hexColor ?? "#16a34a",
    homepageUri: {
      uri: SITE_URL,
      description: "EcoCupon.cl",
    },
    countryCode: "CL",
  }
}

// ── Construcción de LoyaltyObject ────────────────────────────────────────────

export interface BuildObjectOptions {
  couponId: string
  instanceId: string
  consumerName: string
  stamps: number
  goal: number
  prize: string | null
}

export function buildLoyaltyObject(opts: BuildObjectOptions, config: WalletConfig): LoyaltyObject {
  const classId  = loyaltyClassId(config.issuerId, opts.couponId)
  const objectId = loyaltyObjectId(config.issuerId, opts.instanceId)
  // El QR contiene solo el instanceId (UUID opaco). No expone email, teléfono
  // ni ningún dato personal. El escáner del comerciante decodifica el UUID
  // y llama a /api/redeem para confirmar el canje.
  const qrValue = opts.instanceId
  const complete = opts.stamps >= opts.goal

  const textModules: LoyaltyObject["textModulesData"] = []

  if (opts.prize) {
    textModules.push({
      id: "premio",
      header: complete ? "¡Premio disponible!" : "Premio al completar",
      body: opts.prize,
    })
  }

  textModules.push({
    id: "sellos",
    header: "Sellos acumulados",
    body: `${opts.stamps} de ${opts.goal}`,
  })

  return {
    id: objectId,
    classId,
    state: complete ? "COMPLETED" : "ACTIVE",
    accountName: opts.consumerName,
    accountId: opts.instanceId.slice(0, 8).toUpperCase(), // Fragmento opaco
    loyaltyPoints: {
      label: "Sellos",
      balance: { int: opts.stamps },
    },
    barcode: {
      type: "QR_CODE",
      value: qrValue,
      alternateText: opts.instanceId.slice(0, 8).toUpperCase(),
    },
    linksModuleData: {
      uris: [
        {
          id: "ecocupon",
          uri: `${SITE_URL}/cupon/${opts.couponId}/activar/${opts.instanceId}`,
          description: "Ver mi tarjeta en EcoCupon",
        },
      ],
    },
    textModulesData: textModules,
  }
}

// ── Generación del JWT para el enlace "Añadir a Google Wallet" ───────────────

export interface WalletLinkOptions {
  couponId: string
  instanceId: string
  consumerName: string
  businessName: string
  programName: string
  logoUrl: string | null
  stamps: number
  goal: number
  prize: string | null
  hexColor?: string
}

/**
 * Genera el enlace "Añadir a Google Wallet".
 * El JWT incluye tanto la clase como el objeto, de modo que si no existen
 * en la API de Google Wallet se crean automáticamente al guardar.
 *
 * Retorna null si las credenciales no están configuradas.
 */
export function buildWalletSaveUrl(opts: WalletLinkOptions): string | null {
  const config = getWalletConfig()
  if (!config) return null

  const loyaltyClass  = buildLoyaltyClass(
    { couponId: opts.couponId, businessName: opts.businessName,
      programName: opts.programName, logoUrl: opts.logoUrl,
      prize: opts.prize, goal: opts.goal, hexColor: opts.hexColor },
    config,
  )
  const loyaltyObject = buildLoyaltyObject(
    { couponId: opts.couponId, instanceId: opts.instanceId,
      consumerName: opts.consumerName, stamps: opts.stamps,
      goal: opts.goal, prize: opts.prize },
    config,
  )

  const payload: Record<string, unknown> = {
    iss: config.serviceEmail,
    aud: "google",
    typ: "savetowallet",
    iat: Math.floor(Date.now() / 1000),
    // Expira en 1 hora; el enlace generado es de un solo uso por diseño de la API.
    exp: Math.floor(Date.now() / 1000) + 3600,
    origins: [new URL(SITE_URL).hostname],
    payload: {
      loyaltyClasses: [loyaltyClass],
      loyaltyObjects: [loyaltyObject],
    },
  }

  const jwt = signWalletJwt(payload, config)
  return `https://pay.google.com/gp/v/save/${jwt}`
}

// ── Actualización de sellos via REST API ─────────────────────────────────────

/**
 * Actualiza el contador de sellos de un LoyaltyObject existente en Google Wallet.
 * Debe llamarse tras cada canje confirmado.
 *
 * Usa la REST API de Google Wallet (PATCH loyaltyobject).
 * Requiere un access token de OAuth2 generado con las credenciales del service account.
 *
 * Esta función solo tiene efecto si el objeto ya fue guardado en Google Wallet
 * (es decir, el consumidor hizo clic en "Añadir a Google Wallet" previamente).
 * No falla silenciosamente: retorna false si no pudo actualizar.
 */
export async function syncWalletStamps(opts: {
  couponId: string
  instanceId: string
  consumerName: string
  stamps: number
  goal: number
  prize: string | null
}): Promise<boolean> {
  const config = getWalletConfig()
  if (!config) return false

  try {
    const accessToken = await getWalletAccessToken(config)
    if (!accessToken) return false

    const objectId  = loyaltyObjectId(config.issuerId, opts.instanceId)
    const complete  = opts.stamps >= opts.goal

    const patch = {
      loyaltyPoints: { label: "Sellos", balance: { int: opts.stamps } },
      state: complete ? "COMPLETED" : "ACTIVE",
      textModulesData: [
        { id: "sellos", header: "Sellos acumulados", body: `${opts.stamps} de ${opts.goal}` },
        ...(opts.prize
          ? [{ id: "premio", header: complete ? "¡Premio disponible!" : "Premio al completar", body: opts.prize }]
          : []),
      ],
    }

    const url = `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${encodeURIComponent(objectId)}`
    const res = await fetch(url, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    })

    if (!res.ok) {
      const body = await res.text()
      // 404 = el objeto no existe todavía en Google Wallet (el consumidor no
      // ha guardado la tarjeta). No es un error real.
      if (res.status === 404) return false
      console.error("[wallet/sync] PATCH loyaltyObject:", res.status, body.slice(0, 300))
      return false
    }
    return true
  } catch (err) {
    console.error("[wallet/sync] error:", err instanceof Error ? err.message : String(err))
    return false
  }
}

// ── OAuth2 access token para el service account ──────────────────────────────

/**
 * Obtiene un access token de Google OAuth2 para el service account,
 * usando el flujo JWT (sin SDK externo).
 *
 * https://developers.google.com/identity/protocols/oauth2/service-account#httprest
 */
async function getWalletAccessToken(config: WalletConfig): Promise<string | null> {
  const scope = "https://www.googleapis.com/auth/wallet_object.issuer"
  const now   = Math.floor(Date.now() / 1000)

  const jwtPayload = {
    iss: config.serviceEmail,
    scope,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }

  const signedJwt = signWalletJwt(jwtPayload, config)

  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: signedJwt,
      }),
    })

    if (!res.ok) {
      const body = await res.text()
      console.error("[wallet/auth] token request failed:", res.status, body.slice(0, 300))
      return null
    }

    const json = (await res.json()) as { access_token?: string }
    return json.access_token ?? null
  } catch (err) {
    console.error("[wallet/auth] error:", err instanceof Error ? err.message : String(err))
    return null
  }
}
