import test from "node:test"
import assert from "node:assert/strict"
import { effectivePlan, limitsFor } from "../lib/plans.ts"
import { matchInvoice } from "../lib/flow-reconciliation.ts"
import { FLOW_PLANS } from "../lib/pricing.ts"

test("derechos efectivos con prueba simultánea, planes vencidos y planes permanentes",()=>{
  for (const p of ["pro","business","agencia"]) {
    assert.equal(effectivePlan(p,"2099-01-01","2099-02-01"),p)
    assert.equal(effectivePlan(p,"2099-01-01","2020-01-01"),"pro")
    assert.equal(effectivePlan(p,null,"2020-01-01"),"free")
    assert.equal(effectivePlan(p,null,null),p)
  }
  assert.equal(limitsFor("agencia").jumpseller,true)
  assert.equal(limitsFor("free").couponsPerMonth,3)
})
const plan = FLOW_PLANS.business.mensual
const profile = {id:"a",flow_customer_id:"customer",flow_subscription_id:"sus_1",flow_plan:"business",billing_period:"mensual"}
const payment = {flowOrder:7,commerceOrder:"sf7",status:2,amount:plan.amount,currency:"CLP"}
const invoice = {id:12,status:1,amount:plan.amount,currency:"CLP",customerId:"customer",subscriptionId:"sus_1",
  period_start:"2026-01-01 00:00:00",period_end:"2026-02-01 00:00:00",payment}
const sub = {customerId:"customer",subscriptionId:"sus_1",planId:plan.planId,invoices:[invoice]}
test("Flow usa el periodo de la factura conciliada en Chile",()=>{
  assert.equal(matchInvoice(profile,sub,payment).p_until,"2026-02-01T03:00:00.000Z")
})
test("Flow rechaza discrepancias y facturas ambiguas",()=>{
  for (const patch of [{amount:FLOW_PLANS.pro.mensual.amount},{currency:"USD"},{status:3},{flowOrder:8},{commerceOrder:"sf8"}])
    assert.throws(()=>matchInvoice(profile,sub,{...payment,...patch}))
  for (const patch of [{customerId:"b"},{planId:"other"},{invoices:[]},{invoices:[invoice,invoice]},{invoices:[{...invoice,status:0}]}])
    assert.throws(()=>matchInvoice(profile,{...sub,...patch},payment))
})
