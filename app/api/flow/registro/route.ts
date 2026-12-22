import { createHash } from "node:crypto"
import { reconcile } from "@/lib/flow-reconciliation"
import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { FlowError, flowCall, flowDate, type FlowCardStatus, type FlowSubscription } from "@/lib/flow"

/**
 * Flow devuelve acá al comercio después de enrolar la tarjeta (POST con un
 * `token`). Con ese token se confirma el registro y recién ahí se crea la
 * suscripción al plan elegido.
 *
 * No se usa la sesión: la identidad sale del `customerId` que Flow confirma,
 * y ese id se guardó en el perfil cuando el usuario inició el cobro.
 *
 * Pro se otorga solo si la primera factura de Flow quedó pagada. Si el cobro no
 * se concreta, la suscripción igual se guarda y el acceso llegará por el callback
 * cuando Flow cobre; así una tarjeta rechazada no regala un periodo.
 *
 * Una suscripción vigente no se duplica: si ya existe y sigue viva, se informa su
 * estado en vez de crear otra. Solo se crea una nueva cuando la anterior quedó
 * cancelada o terminada, que es el caso de un comercio que vuelve.
 *
 * La vuelta al dashboard va con 303: Flow llega con un POST y un 307 reenviaría
 * ese POST a una página que solo acepta GET, que termina en 405.
 */

/** Cancelada o terminada: ya no sirve y hay que crear otra. */
function isFinished(subscription: FlowSubscription): boolean {
  return subscription.status === 4 && !hasPaidPeriod(subscription)
}

/** El periodo en curso está pagado y sigue vigente. */
function hasPaidPeriod(subscription: FlowSubscription): boolean {
  const end = subscription.period_end ? flowDate(subscription.period_end) : null
  const paid = (subscription.invoices ?? []).some(
    (invoice) =>
      invoice.status === 1 && invoice.period_end === subscription.period_end && invoice.payment?.status === 2,
  )
  return Boolean(end && end > new Date() && paid)
}

/**
 * Suscripción guardada en el perfil. Un id que Flow no conoce (código 1001) se
 * trata como ausente; cualquier otro error se propaga, para no crear una segunda
 * suscripción por un fallo pasajero.
 */
async function currentSubscription(id: string | null): Promise<FlowSubscription | null> {
  if (!id) return null

  try {
    return await flowCall<FlowSubscription>("subscription/get", { subscriptionId: id })
  } catch (error) {
    if (error instanceof FlowError && error.code === 1001) return null
    throw error
  }
}

async function handle(request: Request) {
  const url = new URL(request.url)
  let token = url.searchParams.get("token")

  if (request.method === "POST") {
    const form = await request.formData().catch(() => null)
    token = form?.get("token")?.toString() || token
  }

  const intentId = url.searchParams.get("intent")
  const go = (estado: string) =>
    NextResponse.redirect(new URL("/dashboard/cuenta?estado=" + estado, url), 303)
  const admin = createAdminClient()
  if (!token || !admin || !intentId) return go("error")
  try {
    const { data: intent, error } = await admin
      .from("flow_intents")
      .select("*")
      .eq("id", intentId)
      .eq("token_hash", createHash("sha256").update(token).digest("hex"))
      .single()
    if (error || !intent) return go("error")
    if (intent.state !== "pending") return go("pendiente")
    if (Date.parse(intent.created_at) < Date.now() - 3600000) return go("error")
    const card = await flowCall<FlowCardStatus>("customer/getRegisterStatus", { token })
    if (String(card.status) !== "1" || card.customerId !== intent.customer_id) return go("tarjeta")
    const { data: profile, error: readError } = await admin
      .from("profiles")
      .select("flow_subscription_id")
      .eq("id", intent.user_id)
      .eq("flow_customer_id", card.customerId)
      .single()
    if (readError || !profile) return go("error")
    const current = await currentSubscription(profile.flow_subscription_id)
    if (current && !isFinished(current)) return go(hasPaidPeriod(current) ? "activo" : "pendiente")
    const claim = await admin.rpc("claim_flow_intent", {
      p_id: intentId,
      p_previous: profile.flow_subscription_id,
    })
    if (claim.error) return go("error")
    if (!claim.data) return go("pendiente")
    // Un timeout de creación exige conciliación antes de volver a crear.
    const subscription = await flowCall<FlowSubscription>(
      "subscription/create",
      {
        planId: intent.plan_id,
        customerId: card.customerId,
        external_subscription_id: intentId,
      },
      "POST",
    )
    if (
      !subscription.subscriptionId ||
      subscription.customerId !== card.customerId ||
      subscription.planId !== intent.plan_id
    )
      throw new Error("Contrato inválido")
    const linked = await admin.rpc("link_flow_contract", {
      p_intent: intentId,
      p_subscription: subscription.subscriptionId,
      p_previous: profile.flow_subscription_id,
    })
    if (linked.error) throw new Error("Contrato pendiente")
    const invoice = subscription.invoices?.find((i) => i.status === 1 && i.payment?.status === 2)
    if (!invoice?.payment) return go("pendiente")
    const outcome = await reconcile(admin, invoice.payment, subscription)
    return go(outcome === "historical" ? "pendiente" : "activo")
  } catch {
    const review = await admin
      .from("flow_intents")
      .update({ state: "review" })
      .eq("id", intentId)
      .eq("state", "creating")
    console.error("[flow] registro pendiente de revisión", review.error?.code ?? "provider")
    return go("error")
  }
}

export async function GET(request: Request) {
  return handle(request)
}

export async function POST(request: Request) {
  return handle(request)
}
