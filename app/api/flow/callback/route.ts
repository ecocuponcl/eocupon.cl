import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  FLOW_PLANS,
  flowCall,
  flowDate,
  type FlowPaymentStatus,
  type FlowSubscription,
} from "@/lib/flow"

/**
 * Callback del plan: Flow avisa cada cobro de la suscripción con un `token`.
 * Se consulta el estado y, si el cobro está pagado (status 2), se alinea
 * `plan_ends_at` con el fin del periodo que Flow tiene cubierto.
 *
 * El perfil se resuelve por la suscripción, no por el correo del pagador.
 * `payment/getStatus` no trae `subscriptionId`, pero en los cobros de plan el
 * `commerceOrder` viene como `sus_xxx_<factura>_<fecha>`, así que de ahí sale el
 * id. El correo queda solo como último respaldo, escapado y exigiendo que la
 * cuenta tenga cliente de Flow.
 *
 * `flow_payments.flow_order` es la llave de idempotencia: si Flow reenvía el
 * aviso, el registro y la activación son idempotentes y transaccionales.
 */

const PROFILE_FIELDS = "id, flow_subscription_id"

/** Suscripción que Flow codifica en `commerceOrder` de los cobros de plan. */
function subscriptionFromOrder(value: string | null | undefined): string | null {
  const match = /^(sus_[a-z0-9]+)_/i.exec((value ?? "").trim())
  return match ? match[1] : null
}

/**
 * Un cobro válido es el de una factura de la suscripción o el de un plan
 * configurado. Así, cambiar un precio no invalida los cobros de los planes que
 * ya existen en Flow, y un cargo suelto de verificación de tarjeta se ignora.
 */
function amountMatches(subscription: FlowSubscription, amount: number): boolean {
  const configured = Object.values(FLOW_PLANS).map((plan) => plan.amount)
  const invoiced = (subscription.invoices ?? []).map((invoice) => Number(invoice.amount))
  return [...configured, ...invoiced].includes(amount)
}

function escapeLike(value: string): string {
  // `%`, `_` y `\` son comodines de LIKE: se escapan para que el correo se
  // compare como texto literal.
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null)
  const token = form?.get("token")?.toString() || new URL(request.url).searchParams.get("token")

  if (!token) {
    return NextResponse.json({ error: "Falta el token" }, { status: 400 })
  }

  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ error: "Cobro sin configurar" }, { status: 500 })
  }

  try {
    const payment = await flowCall<FlowPaymentStatus>("payment/getStatus", { token })
    if (payment.status !== 2) {
      // 3 rechazado y 4 anulado: el periodo no se extiende (la cuenta sigue
      // cubierta hasta plan_ends_at) y queda el rastro para poder conciliar.
      if (payment.status === 3 || payment.status === 4) {
        console.warn("[flow] cobro no pagado", {
          flowOrder: payment.flowOrder,
          status: payment.status,
          commerceOrder: payment.commerceOrder ?? null,
        })
      }
      return NextResponse.json({ ok: true, status: payment.status })
    }

    const email = typeof payment.payer === "string" ? payment.payer.trim().toLowerCase() : ""

    let profile: {
      id: string
      flow_subscription_id: string | null
    } | null = null

    const notifiedSubscription =
      (payment.subscriptionId ? String(payment.subscriptionId) : null) ||
      subscriptionFromOrder(payment.commerceOrder)

    if (notifiedSubscription) {
      const { data, error } = await admin
        .from("profiles")
        .select(PROFILE_FIELDS)
        .eq("flow_subscription_id", notifiedSubscription)
        .maybeSingle()
      if (error) throw new Error(error.message)
      profile = data
    }

    if (!profile && !notifiedSubscription && email) {
      const { data, error } = await admin
        .from("profiles")
        .select(PROFILE_FIELDS)
        .ilike("email", escapeLike(email))
        .not("flow_customer_id", "is", null)
        .not("flow_subscription_id", "is", null)
        .maybeSingle()
      if (error) throw new Error(error.message)
      profile = data
    }

    if (!profile?.flow_subscription_id) {
      // El correo es dato personal: en el log queda enmascarado.
      const [usuario, dominio] = email.split("@")
      console.warn("[flow] cobro sin perfil de suscripción", {
        email: dominio ? `${usuario.slice(0, 2)}***@${dominio}` : "***",
        subscriptionId: notifiedSubscription,
        flowOrder: payment.flowOrder,
      })
      return NextResponse.json({ ok: true })
    }

    // La suscripción se consulta antes de aceptar el pago: el monto tiene que
    // corresponder a una de sus facturas o a un plan configurado.
    const subscription = await flowCall<FlowSubscription>("subscription/get", {
      subscriptionId: profile.flow_subscription_id,
    })

    if (subscription.subscriptionId !== profile.flow_subscription_id) {
      throw new Error("Flow devolvió una suscripción distinta de la solicitada")
    }

    const paid = Number(payment.amount)

    if (!Number.isSafeInteger(paid) || paid <= 0 || !amountMatches(subscription, paid)) {
      console.warn("[flow] monto que no calza con el plan", {
        userId: profile.id,
        flowOrder: payment.flowOrder,
      })
      return NextResponse.json({ ok: true, ignored: "amount" })
    }

    const end = subscription.period_end || subscription.next_invoice_date
    const parsed = end ? flowDate(end) : null
    const {data: outcome, error} = await admin.rpc("apply_flow_plan_payment", {
      p_flow_order: payment.flowOrder,
      p_user: profile.id,
      p_subscription: profile.flow_subscription_id,
      p_commerce_order: payment.commerceOrder ?? null,
      p_amount: paid,
      p_period_end: parsed?.toISOString() ?? null,
      // No guardar datos personales ni datos de la tarjeta.
      p_raw: {
        flowOrder: payment.flowOrder,
        commerceOrder: payment.commerceOrder ?? null,
        subscriptionId: profile.flow_subscription_id,
        status: payment.status,
        amount: paid,
        date: payment.paymentData?.date ?? null,
      },
    })

    if (error) throw new Error(error.message)
    if (outcome === "pending_period") {
      console.warn("[flow] cobro pendiente de periodo", {flowOrder: payment.flowOrder})
      // No marcar exitoso un cobro aplicado solo en el libro de pagos.
      return NextResponse.json({error: "Cobro pendiente de conciliación"}, {status: 503})
    }
    if (outcome === "duplicate") return NextResponse.json({ok: true, duplicated: true})
    if (outcome === "applied" || outcome === "expired_period") return NextResponse.json({ok: true})
    if (outcome === "invalid_payment" || outcome === "subscription_changed" || outcome === "order_conflict") {
      console.warn("[flow] cobro no aplicado", {flowOrder: payment.flowOrder, outcome})
      return NextResponse.json({ok: true, ignored: outcome})
    }
    throw new Error("Resultado de conciliación desconocido")
  } catch (error) {
    console.error("[flow] no se pudo procesar el cobro", error)
    return NextResponse.json({ error: "No se pudo procesar el cobro" }, { status: 500 })
  }
}