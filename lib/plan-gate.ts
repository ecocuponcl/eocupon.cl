/**
 * plan-gate.ts
 *
 * Helpers para verificar el plan efectivo de un usuario autenticado desde
 * route handlers del servidor. No depende de cookies ni de Next.js Request:
 * acepta el cliente Supabase como parámetro para ser usable tanto desde
 * rutas de sesión (createClient con cookies) como desde rutas MCP (Bearer JWT).
 */
import "server-only"

import type { SupabaseClient as AnySupabaseClient } from "@supabase/supabase-js"

import { PLAN_RANK as RANK, effectivePlan, type PlanType } from "@/lib/plans"

/**
 * Lee los campos de plan del perfil del usuario y devuelve el plan efectivo.
 * Acepta cualquier cliente Supabase (sesión cookie o Bearer JWT).
 */
export async function readEffectivePlan(
  supabase: AnySupabaseClient,
  userId: string,
): Promise<PlanType> {
  const { data, error } = await supabase
    .from("profiles")
    .select("plan_type, trial_ends_at, plan_ends_at")
    .eq("id", userId)
    .single()
  if (error || !data) throw Object.assign(new Error("Plan no disponible"), {status: 503})
  return effectivePlan(data?.plan_type, data?.trial_ends_at, data?.plan_ends_at)
}

/**
 * Lanza si el plan efectivo no cumple el mínimo requerido.
 * Jerarquía: free < pro < business
 */


export async function requirePlan(
  supabase: AnySupabaseClient,
  userId: string,
  minimum: PlanType,
  errorMessage: string,
): Promise<PlanType> {
  const plan = await readEffectivePlan(supabase, userId)
  if (RANK[plan] < RANK[minimum]) {
    throw Object.assign(new Error(errorMessage), { status: 403, plan })
  }
  return plan
}

/**
 * Lanza si el plan efectivo no es exactamente el requerido.
 */
export async function requireExactPlan(
  supabase: AnySupabaseClient,
  userId: string,
  required: PlanType,
  errorMessage: string,
): Promise<PlanType> {
  const plan = await readEffectivePlan(supabase, userId)
  if (plan !== required) {
    throw Object.assign(new Error(errorMessage), { status: 403, plan })
  }
  return plan
}

/** Helper para extraer el status de un error lanzado por requirePlan. */
export function planErrorStatus(err: unknown): number {
  return (err as { status?: number })?.status ?? 500
}
