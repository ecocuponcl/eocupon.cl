import test from "node:test"
import assert from "node:assert/strict"
import { effectivePlan, limitsFor } from "../lib/plans.ts"
import { matchInvoice } from "../lib/flow-reconciliation.ts"
import { FLOW_PLANS, LEGACY_PLANS } from "../lib/pricing.ts"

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
const plan = LEGACY_PLANS.business.mensual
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
  process.env.FLOW_ENV = "sandbox"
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

test("la oferta JSON-LD coincide con el precio configurado con IVA", async () => {
  const { softwareApplicationJsonLd } = await import("../lib/seo.ts")
  const { amountCLP } = await import("../lib/pricing.ts")
  const offers = softwareApplicationJsonLd().offers
  assert.deepEqual(offers.map(o=>Number(o.price)), ["pro","business","agencia"].map(p=>amountCLP(p)))
  for (const o of offers) assert.match(o.description, /IVA incluido/)
  assert.deepEqual(offers.map(o=>Number(o.price)), [10710,35581,71281])
  assert.equal(amountCLP("pro","anual"),95200)
  assert.notEqual(FLOW_PLANS.business.mensual.planId, plan.planId)
  const current = FLOW_PLANS.business.mensual
  const paid = {...payment,amount:current.amount}
  const linked = {...sub,planId:current.planId,invoices:[{...invoice,amount:paid.amount,payment:paid}]}
  const lock = {plan_id:current.planId,amount:paid.amount,plan:"business",period:"mensual",customer_id:"customer",state:"linked"}
  assert.equal(matchInvoice(profile,linked,paid,lock).p_amount,35581)
  assert.throws(()=>matchInvoice(profile,linked,paid))
})

test("Flow simulado, selección explícita, plan, cliente y retorno de inscripción", async t => {
  const { ensurePlan, ensureCustomer, startCardRegister } = await import("../lib/flow.ts")
  const calls=[]
  t.mock.method(global,"fetch",async (url,init)=>{
    assert.equal(url.origin,"https://sandbox.flow.cl")
    calls.push(url.pathname)
    if (url.pathname.endsWith("/plans/get"))
      return Response.json({amount:FLOW_PLANS.business.mensual.amount,currency:"CLP",interval:3,interval_count:1})
    if (url.pathname.endsWith("/customer/create")) {
      assert.equal(init.body.get("externalId"),"owner")
      return Response.json({customerId:"cust"})
    }
    assert.equal(init.body.get("customerId"),"cust")
    assert.equal(new URL(init.body.get("url_return")).searchParams.get("intent"),"intent-test")
    return Response.json({url:"https://sandbox.flow.cl/",token:"fixture"})
  })
  process.env.FLOW_ENV="test"
  await assert.rejects(ensurePlan("business","mensual"),/FLOW_ENV/)
  assert.equal(calls.length,0)
  process.env.FLOW_ENV="sandbox"
  process.env.FLOW_API_KEY="fixture"
  process.env.FLOW_SECRET_KEY="fixture"
  await ensurePlan("business","mensual")
  const customer = await ensureCustomer({id:"owner", email:"test@example.invalid"},null)
  assert.equal((await startCardRegister(customer,"intent-test")).token,"fixture")
  assert.equal(calls.length,3)
})

test("Flow simulado, tarjeta rechazada, contrato cancelado vencido, registro y repetición", async t=>{
  process.env.NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:54327"
  process.env.SUPABASE_SERVICE_ROLE_KEY="fixture"
  process.env.FLOW_ENV="sandbox"
  process.env.FLOW_API_KEY="fixture"
  process.env.FLOW_SECRET_KEY="fixture"
  const {POST}=await import("../app/api/flow/registro/route.ts")
  let card="0", state="pending", created=0
  t.mock.method(global,"fetch",async (url,init)=>{
    const path=new URL(url).pathname
    if(path.endsWith("/flow_intents")) return Response.json({state,created_at:new Date().toISOString(),customer_id:"customer",plan_id:plan.planId,user_id:"a",plan:"business",period:"mensual",amount:plan.amount})
    if(path.endsWith("/customer/getRegisterStatus")) return Response.json({status:card,customerId:"customer"})
    if(path.endsWith("/profiles")) return Response.json({...profile,flow_subscription_id:state==="linked"?"sus_1":"old"})
    if(path.endsWith("/subscription/get")) return Response.json({status:4,subscriptionId:"old",period_end:"2020-01-01 00:00:00"})
    if(path.endsWith("/rpc/claim_flow_intent")) return Response.json(true)
    if(path.endsWith("/subscription/create")) {
      created++
      assert.equal(init.body.get("planId"),plan.planId)
      return Response.json(sub)
    }
    if(path.endsWith("/rpc/link_flow_contract")) {
      state="linked"
      return new Response(null,{status:204})
    }
    if(path.endsWith("/flow_reconciliation")) return new Response(null,{status:204})
    if(path.endsWith("/rpc/apply_flow_invoice")) return Response.json("historical")
    throw Error("unexpected "+path)
  })
  async function register(){
    const r=await POST(new Request("http://localhost/api/flow/registro?intent=fixture",
      {method:"POST",body:new URLSearchParams({token:"fixture"})}))
    assert.equal(r.status,303)
    return new URL(r.headers.get("location")).searchParams.get("estado")
  }
  assert.equal(await register(),"tarjeta")
  assert.equal(created,0)
  card="1"
  assert.equal(await register(),"pendiente")
  assert.equal(state,"linked")
  assert.equal(await register(),"pendiente")
  assert.equal(created,1)
})

test("Flow conserva el precio histórico vinculado y exige factura coherente",()=>{
  const locked={plan_id:"anterior",amount:15000,plan:"business",period:"mensual",customer_id:"customer",state:"linked"}
  const paid={...payment,amount:15000}
  const previous={...sub,planId:"anterior",invoices:[{...invoice,payment:paid,amount:15000}]}
  assert.equal(matchInvoice(profile,previous,paid,locked).p_amount,15000)
  assert.throws(()=>matchInvoice(profile,previous,paid))
  for(const patch of [{state:"pending"},{customer_id:"other"},{plan:"pro"},{period:"anual"}])
    assert.throws(()=>matchInvoice(profile,previous,paid,{...locked,...patch}))
  assert.throws(()=>matchInvoice(profile,{...sub,invoices:[{...invoice,payment:{...payment,status:3}}]},payment))
})
