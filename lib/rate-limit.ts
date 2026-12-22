import "server-only"

import type { NextRequest } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"

/**
 * Rate limiting para endpoints públicos anónimos.
 *
 * El estado vive en Postgres (migración 20261220230000_rate_limits.sql):
 * ventana fija por minuto, con contador por clave y bloqueo advisory.
 * La app corre en Vercel Fluid Compute, así que un contador en memoria de la
 * función no sirve como límite global; la base sí.
 *
 * En lecturas y telemetría hay continuidad ante fallos. Las activaciones se detienen.
 * En lecturas, si la RPC falla (proveedor caído, clave sin configurar),
 * la petición se acepta y se registra el error. No se bloquea un flujo legítimo
 * de generación, consulta o canje por una falla del limitador.
 *
 * Claves por IP: Vercel pone la IP del cliente en `x-forwarded-for`. Detrás de
 * NAT/carrier-grade NAT hay muchos visitantes legítimos con la misma IP, por
 * eso los topes por IP son generosos y el límite operativo real es el más
 * específico (IP + cupón en /api/track). Los usuarios autenticados no pasan por
 * estos endpoints: son rutas de visitante, así que no hay clave por usuario.
 */

/** IP del cliente tal como la reporta Vercel; "unknown" si no llega nada. */
export function clientIp(req: NextRequest | Request): string {
  const forwarded = req.headers.get("x-forwarded-for") || ""
  const first = forwarded.split(",")[0]?.trim()
  if (first && /^[0-9a-fA-F.:]{1,45}$/.test(first)) return first
  const real = req.headers.get("x-real-ip")?.trim()
  if (real && /^[0-9a-fA-F.:]{1,45}$/.test(real)) return real
  return "unknown"
}

/** Sanitiza la clave: sin separadores ambiguos y acotada en longitud. */
function safeKey(part: string): string {
  return part.replace(/[^0-9a-zA-Z.:_-]/g, "").slice(0, 180) || "unknown"
}

/** Lee un tope numérico desde una variable de entorno, con valor por defecto. */
function limitFromEnv(name: string, fallback: number): number {
  const raw = Number(process.env[name])
  return Number.isSafeInteger(raw) && raw > 0 ? raw : fallback
}

export interface RateDecision {
  allowed: boolean
  /** Motivo del rechazo cuando allowed=false; vacío si pasó. */
  reason: "" | "rate_limited" | "limiter_unavailable"
}

async function hit(key: string, limit: number): Promise<RateDecision> {
  const admin = createAdminClient()
  if (!admin) {
    console.warn("[rate-limit] sin service role: limitador no disponible")
    return { allowed: true, reason: "limiter_unavailable" }
  }
  const { data, error } = await admin.rpc("check_rate_limit", {
    p_key: key,
    p_limit: limit,
    p_seconds: 60,
  })
  if (error) {
    // Proveedor caído o RPC inaccesible: no bloqueamos el flujo del producto.
    console.error("[rate-limit] RPC falló:", error.message)
    return { allowed: true, reason: "limiter_unavailable" }
  }
  return data === false
    ? { allowed: false, reason: "rate_limited" }
    : { allowed: true, reason: "" }
}

/**
 * /api/track — dos ventanas por minuto:
 *   1) IP + coupon_id (tope operativo): captura inflado dirigido a un cupón
 *      concreto sin importar cuántos cupones distintos toca el atacante.
 *   2) IP global de la ruta (tope antisionamiento): muy generoso para que una
 *      NAT corporativa o de carrier con tráfico legítimo no lo alcance.
 */
export async function allowTrack(
  req: NextRequest | Request,
  couponId: string,
): Promise<RateDecision> {
  const ip = safeKey(clientIp(req))
  const coupon = safeKey(couponId)
  const perCoupon = await hit(
    `track:c:${ip}:${coupon}`,
    limitFromEnv("RATE_LIMIT_TRACK_COUPON_PER_MIN", 20),
  )
  if (!perCoupon.allowed) return perCoupon
  return hit(`track:i:${ip}`, limitFromEnv("RATE_LIMIT_TRACK_IP_PER_MIN", 240))
}

/**
 * /api/coupon-instance — tope por IP por minuto. La deduplicación real de
 * activaciones ya la hace la base (instancia activa por teléfono, unicidad por
 * visita); este tope solo evita ráfagas de filas basura y de lecturas previas.
 */
export async function allowInstance(
  req: NextRequest | Request,
  method: "GET" | "POST",
): Promise<RateDecision> {
  const ip = safeKey(clientIp(req))
  const suffix = method === "POST" ? "post" : "get"
  const env =
    method === "POST"
      ? "RATE_LIMIT_INSTANCE_POST_IP_PER_MIN"
      : "RATE_LIMIT_INSTANCE_GET_IP_PER_MIN"
  const result=await hit(
    `ci:${suffix}:${ip}`,
    limitFromEnv(env, method === "POST" ? 10 : 240),
  )
  return method==="POST" && result.reason==="limiter_unavailable" ? {...result,allowed:false}:result
}
