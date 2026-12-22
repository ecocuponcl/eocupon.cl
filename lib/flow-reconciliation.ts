import "server-only"
import type { SupabaseClient } from "@supabase/supabase-js"
import { flowCall, flowDate, type FlowPaymentStatus, type FlowSubscription } from "./flow"
import { LEGACY_PLANS, isBillingPeriod, isPaidPlan } from "./pricing"

type Contract = {
  id: string
  flow_customer_id: string
  flow_subscription_id: string
  flow_plan: string | null
  billing_period: string
}

export function matchInvoice(
  profile: Contract,
  sub: FlowSubscription,
  paid: FlowPaymentStatus,
  locked?: { plan_id: string; amount: number; plan: string; period: string; customer_id: string; state: string } | null,
) {
  const plan = profile.flow_plan ?? "pro"
  const period = profile.billing_period
  if (!isPaidPlan(plan) || !isBillingPeriod(period)) throw new Error("contract")
  const expected = LEGACY_PLANS[plan][period]
  if (
    !expected ||
    (locked && (locked.plan !== plan || locked.period !== period || locked.state !== "linked" ||
      locked.customer_id !== profile.flow_customer_id)) ||
    !Number.isSafeInteger(Number(paid.amount)) || Number(paid.amount) <= 0 ||
    sub.customerId !== profile.flow_customer_id ||
    sub.subscriptionId !== profile.flow_subscription_id ||
    sub.planId !== (locked?.plan_id ?? expected.planId) ||
    paid.status !== 2 ||
    paid.currency !== "CLP" ||
    !Number.isSafeInteger(paid.flowOrder) ||
    !paid.commerceOrder ||
    (paid.subscriptionId && String(paid.subscriptionId) !== sub.subscriptionId) ||
    Number(paid.amount) !== (locked?.amount ?? expected.amount)
  )
    throw new Error("contract")
  const matches = sub.invoices?.filter(
    (i) =>
      i.payment?.flowOrder === paid.flowOrder &&
      i.payment.commerceOrder === paid.commerceOrder &&
      i.payment.status === paid.status &&
      i.payment.currency === paid.currency &&
      Number(i.payment.amount) === Number(paid.amount) &&
      i.subscriptionId === sub.subscriptionId &&
      i.customerId === sub.customerId &&
      i.currency === paid.currency &&
      Number(i.amount) === Number(paid.amount) &&
      i.status === 1,
  )
  if (matches?.length !== 1 || !Number.isSafeInteger(matches[0].id)) throw new Error("invoice")
  const invoice = matches[0]
  const start = flowDate(invoice.period_start)
  const end = flowDate(invoice.period_end)
  if (!start || !end || end <= start || start > new Date()) throw new Error("period")
  return {
    p_order: paid.flowOrder,
    p_commerce: paid.commerceOrder,
    p_user: profile.id,
    p_customer: sub.customerId,
    p_subscription: sub.subscriptionId,
    p_invoice: invoice.id,
    p_plan: plan,
    p_period: period,
    p_until: end.toISOString(),
    p_amount: Number(paid.amount),
  }
}

export async function reconcile(db: SupabaseClient, paid: FlowPaymentStatus, known?: FlowSubscription) {
  let sid =
    known?.subscriptionId ||
    paid.subscriptionId?.toString() ||
    /^(sus_[a-z0-9]+)_/i.exec(paid.commerceOrder ?? "")?.[1]
  if (
    !paid.commerceOrder ||
    paid.status !== 2 ||
    !Number.isSafeInteger(paid.flowOrder) ||
    !Number.isSafeInteger(Number(paid.amount))
  )
    throw new Error("payment")
  // El correo solo identifica una suscripción candidata. La factura debe acreditar
  // orden, cliente, contrato, plan, monto y periodo antes de aplicar un cobro.
  if (!sid && typeof paid.payer === "string" && paid.payer.trim()) {
    const candidate = await db
      .from("profiles")
      .select("flow_subscription_id")
      .eq("email", paid.payer.trim().toLowerCase())
      .not("flow_subscription_id", "is", null)
      .maybeSingle()
    if (!candidate.error) sid = candidate.data?.flow_subscription_id
  }
  const { error: queueError } = await db.from("flow_reconciliation").upsert(
    {
      flow_order: paid.flowOrder,
      amount: Number(paid.amount),
      commerce_order: paid.commerceOrder,
      subscription_id: sid ?? null,
    },
    { onConflict: "flow_order", ignoreDuplicates: true },
  )
  if (queueError) throw new Error("queue")
  try {
    if (!sid) throw new Error("subscription")
    const { data: profile, error } = await db
      .from("profiles")
      .select("id,flow_customer_id,flow_subscription_id,flow_plan,billing_period")
      .eq("flow_subscription_id", sid)
      .single()
    if (error || !profile) throw new Error("subscription")
    const { data: locked, error: lockError } = await db
      .from("flow_intents")
      .select("plan_id,amount,plan,period,customer_id,state")
      .eq("user_id", profile.id)
      .eq("subscription_id", sid)
      .maybeSingle()
    if (lockError) throw new Error("contract")
    const sub = known ?? (await flowCall<FlowSubscription>("subscription/get", { subscriptionId: sid }))
    const args = matchInvoice(profile, sub, paid, locked)
    const result = await db.rpc("apply_flow_invoice", args)
    if (result.error) throw new Error("transaction")
    return result.data as string
  } catch (e) {
    const reason =
      e instanceof Error && /^(subscription|contract|invoice|period|transaction)$/.test(e.message)
        ? e.message
        : "provider"
    const { error } = await db
      .from("flow_reconciliation")
      .update({ reason, updated_at: new Date().toISOString() })
      .eq("flow_order", paid.flowOrder)
      .not("reason", "in", "(applied,historical)")
    if (error) console.error("[flow] reconciliation log", error.code)
    throw new Error(reason)
  }
}

// Reconsulta la factura al proveedor. Nunca usa el importe de la cola como prueba de pago.
export async function retryFlow(db: SupabaseClient) {
  const { data: jobs, error } = await db
    .from("flow_reconciliation")
    .select("flow_order,subscription_id,commerce_order")
    .in("reason", ["provider", "invoice", "transaction", "subscription", "pending", "period"])
    .not("subscription_id", "is", null)
    .order("updated_at")
    .limit(5)
  if (error) throw new Error("Cola Flow no disponible")
  const results = await Promise.allSettled(
    jobs.map(async (job) => {
      const { error: touch } = await db
        .from("flow_reconciliation")
        .update({ updated_at: new Date().toISOString() })
        .eq("flow_order", job.flow_order)
      if (touch) throw new Error("No se pudo actualizar la cola")
      const sub = await flowCall<FlowSubscription>("subscription/get", {
        subscriptionId: job.subscription_id,
      })
      const payment = sub.invoices?.find((i) => i.payment?.flowOrder === job.flow_order)?.payment
      if (
        !payment ||
        payment.commerceOrder !== job.commerce_order ||
        sub.subscriptionId !== job.subscription_id
      )
        throw new Error("Factura pendiente")
      return reconcile(db, payment, sub)
    }),
  )
  return { checked: jobs.length, failed: results.filter((r) => r.status === "rejected").length }
}
