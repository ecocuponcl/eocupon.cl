import test from "node:test"
import assert from "node:assert/strict"
import { effectivePlan, limitsFor } from "../lib/plans.ts"
import { matchInvoice } from "../lib/flow-reconciliation.ts"
import { FLOW_PLANS } from "../lib/pricing.ts"

test("derechos efectivos con prueba simultánea, planes vencidos y planes permanentes", () => {
  for (const p of ["pro", "business", "agencia"]) {
    assert.equal(effectivePlan(p, "2099-01-01", "2099-02-01"), p)
    assert.equal(effectivePlan(p, "2099-01-01", "2020-01-01"), "pro")
    assert.equal(effectivePlan(p, null, "2020-01-01"), "free")
    assert.equal(effectivePlan(p, null, null), p)
  }
  assert.equal(limitsFor("agencia").jumpseller, true)
  assert.equal(limitsFor("free").couponsPerMonth, 3)
})
const plan = FLOW_PLANS.business.mensual
const profile = {
  id: "a",
  flow_customer_id: "customer",
  flow_subscription_id: "sus_1",
  flow_plan: "business",
  billing_period: "mensual",
}
const payment = { flowOrder: 7, commerceOrder: "sf7", status: 2, amount: plan.amount, currency: "CLP" }
const invoice = {
  id: 12,
  status: 1,
  amount: plan.amount,
  currency: "CLP",
  customerId: "customer",
  subscriptionId: "sus_1",
  period_start: "2026-01-01 00:00:00",
  period_end: "2026-02-01 00:00:00",
  payment,
}
const sub = { customerId: "customer", subscriptionId: "sus_1", planId: plan.planId, invoices: [invoice] }
test("Flow usa el periodo de la factura conciliada en Chile", () => {
  assert.equal(matchInvoice(profile, sub, payment).p_until, "2026-02-01T03:00:00.000Z")
})
test("Flow rechaza discrepancias y facturas ambiguas", () => {
  for (const patch of [
    { amount: FLOW_PLANS.pro.mensual.amount },
    { currency: "USD" },
    { status: 3 },
    { flowOrder: 8 },
    { commerceOrder: "sf8" },
  ])
    assert.throws(() => matchInvoice(profile, sub, { ...payment, ...patch }))
  for (const patch of [
    { customerId: "b" },
    { planId: "other" },
    { invoices: [] },
    { invoices: [invoice, invoice] },
    { invoices: [{ ...invoice, status: 0 }] },
  ])
    assert.throws(() => matchInvoice(profile, { ...sub, ...patch }, payment))
})

test("callback HTTP real con Flow y PostgREST simulados y reintento de conciliación", async t => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54327"
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture"
  process.env.FLOW_API_KEY = "fixture"
  process.env.FLOW_SECRET_KEY = "fixture"
  const { POST } = await import("../app/api/flow/callback/route.ts")
  let attempts = 0
  let paid = {...payment, subscriptionId:sub.subscriptionId}
  t.mock.method(global,"fetch",async (url,init)=>{
    const path = new URL(url).pathname
    if(path.endsWith("/payment/getStatus")) return Response.json(paid)
    if(path.endsWith("/subscription/get")) return Response.json(sub)
    if(path.endsWith("/flow_reconciliation")) return new Response(null,{status:204})
    if(path.endsWith("/profiles")) return Response.json(profile)
    if(path.endsWith("/flow_intents")) return Response.json([])
    if(path.endsWith("/rpc/apply_flow_invoice")) {
      assert.equal(JSON.parse(init.body).p_invoice,invoice.id)
      attempts++
      if(attempts===1) return Response.json({code:"fixture"},{status:400})
      return Response.json(attempts===2?"applied":"duplicate")
    }
    throw Error("Unexpected path "+path)
  })
  const run=()=>POST(new Request("http://localhost/api/flow/callback",
    {method:"POST",body:new URLSearchParams({token:"fixture"})}))
  assert.equal((await run()).status,503)
  assert.equal((await (await run()).json()).result,"applied")
  assert.equal((await (await run()).json()).duplicated,true)
  paid={...paid,status:3}
  assert.equal((await (await run()).json()).status,3)
  assert.equal(attempts,3)
})
