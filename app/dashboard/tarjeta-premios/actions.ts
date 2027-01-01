"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { effectivePlan, limitsFor } from "@/lib/plans"

export async function createRewardsCard(input: {
  title: string; business: string; goal: number; prize: string; description: string
}): Promise<{ id?: string; error?: string }> {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return { error: "Inicia sesión para continuar." }
  if (!input || typeof input.title !== "string" || typeof input.business !== "string" ||
      typeof input.prize !== "string" || typeof input.description !== "string") return { error: "Datos inválidos." }
  const title = input.title.trim(), business = input.business.trim(), prize = input.prize.trim()
  if (!title || title.length > 60 || !business || business.length > 100 || !prize || prize.length > 160 ||
      !Number.isInteger(input.goal) || input.goal < 2 || input.goal > 30 || input.description.length > 500) {
    return { error: "Completa el nombre, negocio, premio y una meta de 2 a 30 sellos." }
  }
  const { data: profile } = await db.from("profiles").select("plan_type,trial_ends_at,plan_ends_at").eq("id", user.id).maybeSingle()
  if (!limitsFor(effectivePlan(profile?.plan_type, profile?.trial_ends_at, profile?.plan_ends_at)).loyalty) {
    return { error: "La tarjeta de premios requiere un plan activo." }
  }
  const { data: databaseReady } = await db.rpc("rewards_standalone_ready")
  if (databaseReady !== true) return { error: "La creación de tarjetas de premios está pendiente de activación. Puedes seguir usando tus cupones." }
  // RLS y el trigger enforce_plan_limits siguen siendo la barrera real.
  const { data, error } = await db.from("coupons").insert({
    user_id: user.id, title, business_name: business, description: input.description.trim(),
    coupon_code: "PREMIO" + crypto.randomUUID().replaceAll("-", "").slice(0, 18).toUpperCase(),
    discount_percentage: 0, loyalty_goal: input.goal, loyalty_prize: prize,
    redemption_period: "unlimited", is_public: true,
  }).select("id").single()
  if (error || !data) {
    console.error("[rewards/create]", error?.code)
    return { error: "No pudimos crear la tarjeta. Verifica tu plan o vuelve a intentar." }
  }
  revalidatePath("/dashboard/tarjeta-premios")
  return { id: data.id }
}
