import { createHash, randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  ensureCustomer,
  ensurePlan,
  FLOW_PLANS,
  isBillingPeriod,
  isFlowCommerceInactive,
  isPaidPlan,
  FlowError,
  startCardRegister,
} from "@/lib/flow"

/**
 * Primer paso de la suscripción: crea (o reutiliza) el plan y el cliente en
 * Flow y devuelve la URL donde el comercio enrola su tarjeta. Al volver, Flow
 * llama a /api/flow/registro y ahí recién se crea la suscripción.
 *
 * El cuerpo trae { plan, period }: plan ∈ instagram(=pro) | jumpseller(=business),
 * period ∈ mensual | anual (anual solo para el plan Instagram).
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: "Inicia sesión para suscribirte." }, { status: 401 })
  }

  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ error: "El cobro no está configurado en el servidor." }, { status: 500 })
  }

  const body = await request.json().catch(() => null)
  const plan = body?.plan
  const period = body?.period
  if (!isPaidPlan(plan) || !isBillingPeriod(period)) {
    return NextResponse.json({ error: "Elige un plan válido y su periodo." }, { status: 400 })
  }
  if (!FLOW_PLANS[plan][period]) {
    return NextResponse.json({ error: "Ese plan se contrata solo con pago mensual." }, { status: 400 })
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("rut, flow_customer_id")
    .eq("id", user.id)
    .single()

  if (profileError) return NextResponse.json({ error: "No pudimos consultar tu perfil" }, { status: 503 })
  if (!profile?.rut) {
    return NextResponse.json({ error: "Guarda el RUT de tu comercio antes de suscribirte." }, { status: 400 })
  }

  try {
    const offer = await ensurePlan(plan, period)
    const customerId = await ensureCustomer(user, profile.flow_customer_id)

    if (customerId !== profile.flow_customer_id) {
      const { error } = await admin
        .from("profiles")
        .update({ flow_customer_id: customerId })
        .eq("id", user.id)
      if (error) throw new Error(`No se pudo guardar el cliente de Flow: ${error.message}`)
    }

    const intent = randomUUID()
    const register = await startCardRegister(customerId, intent)
    const target = new URL(register.url)
    if (target.protocol !== "https:" || !/(^|\.)flow\.cl$/.test(target.hostname) || !register.token)
      throw new Error("Registro inválido")
    const { error } = await admin.from("flow_intents").insert({
      id: intent,
      user_id: user.id,
      customer_id: customerId,
      period,
      plan,
      plan_id: offer.planId,
      amount: offer.amount,
      token_hash: createHash("sha256").update(register.token).digest("hex"),
    })
    if (error) throw new Error("Registro no disponible")
    target.searchParams.set("token", register.token)
    return NextResponse.json({ url: target.href })
  } catch (error) {
    if (error instanceof FlowError && isFlowCommerceInactive(error)) {
      // No se generó un checkout ni se inició un cobro. Lo resuelve el titular
      // habilitando su comercio en Flow; no mostrar errores internos al cliente.
      console.error("[flow] comercio de cobros desactivado", { code: error.code })
      return NextResponse.json(
        {
          code: "FLOW_COMMERCE_INACTIVE",
          error: "Los pagos no están disponibles por el momento. No se realizó ningún cobro.",
        },
        { status: 503 },
      )
    }
    console.error("[flow] no se pudo iniciar la suscripción", {
      providerCode: error instanceof FlowError ? error.code : undefined,
      errorType: error instanceof Error ? error.name : "UnknownError",
      plan,
      period,
    })
    return NextResponse.json({ error: "No pudimos abrir el pago. Inténtalo más tarde." }, { status: 502 })
  }
}
