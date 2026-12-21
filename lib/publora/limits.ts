/**
 * Topes de publicación social controlados desde Ecocupon.
 *
 * Espejan el plan Starter de Publora (3 cuentas sociales, 15 publicaciones al
 * mes, 3 programadas simultáneas, horizonte de 7 días, videos de hasta 50 MB)
 * para que el control no dependa solo del proveedor. La base los vuelve a
 * aplicar con el trigger `publora_post_caps` (migración 20261221093000);
 * estas funciones son la primera línea en el servidor y la fuente de las pruebas.
 *
 * Los topes se pueden mover por entorno sin migrar: PUBLORA_POSTS_PER_MONTH,
 * PUBLORA_SCHEDULED_MAX, PUBLORA_HORIZON_DAYS, PUBLORA_VIDEO_MB y
 * PUBLORA_ACCOUNTS_MAX.
 */

export interface PubloraCaps {
  postsPerMonth: number
  scheduledMax: number
  horizonDays: number
  videoMB: number
  accountsMax: number
}

function intFromEnv(name: string, fallback: number): number {
  const raw = Number(process.env[name])
  return Number.isSafeInteger(raw) && raw > 0 ? raw : fallback
}

export function publoraCaps(): PubloraCaps {
  return {
    postsPerMonth: intFromEnv("PUBLORA_POSTS_PER_MONTH", 15),
    scheduledMax: intFromEnv("PUBLORA_SCHEDULED_MAX", 3),
    horizonDays: intFromEnv("PUBLORA_HORIZON_DAYS", 7),
    videoMB: intFromEnv("PUBLORA_VIDEO_MB", 50),
    accountsMax: intFromEnv("PUBLORA_ACCOUNTS_MAX", 3),
  }
}

export type PubloraCapReason =
  | ""
  | "month_exhausted"
  | "scheduled_concurrency"
  | "horizon_invalid"
  | "video_too_large"
  | "accounts_limit"

export interface CapCheckInput {
  postsThisMonth: number
  scheduledNow: number
  scheduledAt: Date | null
  /** Tamaño del video en bytes, cuando el contenido lo traiga. */
  videoBytes?: number | null
  now?: Date
}

/** Decide si una publicación nueva cabe dentro de los topes vigentes. */
export function checkPubloraCaps(input: CapCheckInput): {
  ok: boolean
  reason: PubloraCapReason
} {
  const caps = publoraCaps()
  const now = input.now ?? new Date()

  if (input.postsThisMonth >= caps.postsPerMonth) {
    return { ok: false, reason: "month_exhausted" }
  }

  const immediate = input.scheduledAt === null
  const future = input.scheduledAt !== null && input.scheduledAt.getTime() > now.getTime()

  if (future && input.scheduledNow >= caps.scheduledMax) {
    return { ok: false, reason: "scheduled_concurrency" }
  }

  if (input.scheduledAt !== null) {
    const horizonMs = caps.horizonDays * 86_400_000
    const at = input.scheduledAt.getTime()
    if (!future || at - now.getTime() > horizonMs) {
      return { ok: false, reason: "horizon_invalid" }
    }
  }

  if (typeof input.videoBytes === "number" && input.videoBytes > caps.videoMB * 1024 * 1024) {
    return { ok: false, reason: "video_too_large" }
  }

  // `immediate` sin programación no consume concurrency; los otros casos ya pasaron.
  return { ok: true, reason: immediate ? "" : "" }
}

/** Mensajes en español para cada rechazo, reutilizables por API y MCP. */
export const CAP_MESSAGES: Record<PubloraCapReason, string> = {
  "": "",
  month_exhausted:
    "Se alcanzó el límite mensual de publicaciones (15). Queda disponible el próximo mes.",
  scheduled_concurrency:
    "Solo se pueden mantener 3 publicaciones programadas a la vez. Publica o cancela una antes de programar otra.",
  horizon_invalid:
    "La programación debe quedar entre ahora y 7 días adelante.",
  video_too_large: "El video supera el máximo de 50 MB.",
  accounts_limit:
    "Ya están conectadas las 3 cuentas sociales permitidas.",
}
