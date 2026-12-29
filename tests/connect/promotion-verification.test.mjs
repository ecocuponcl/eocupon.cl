import test from "node:test"
import assert from "node:assert/strict"
import { assessStorePromotion } from "../../lib/connect/promotion-verification.ts"

const now = Date.parse("2026-12-29T15:00:00Z")
const expected = { code:"DEMO15", productId:"123", discount:15, expiresAt:"2027-01-03T00:00:00Z" }
const offer = { enabled:true,status:"active",discount_target:"categories",products:[{id:123}],
  discount_amount_percent:15,discount_amount_fix:0,begins_at:"2026-12-28T00:00:00Z",
  expires_at:"2027-01-03T00:00:00Z",lasts:"date",coupons:[{code:"DEMO15",usage_limit:3,times_used:0}] }
const check = (patch={}) => assessStorePromotion([{promotion:{...offer,...patch}}], expected, now)
test("matches exact code, product, percentage and validity",()=>assert.equal(check().matched,true))
test("missing code",()=>assert.equal(check({coupons:[{code:"OTHER"}]}).matched,false))
test("wrong product",()=>assert.equal(check({products:[{id:456}]}).matched,false))
test("wrong discount",()=>assert.equal(check({discount_amount_percent:20}).matched,false))
test("disabled offer",()=>assert.equal(check({enabled:false}).matched,false))
test("expired offer",()=>assert.equal(check({expires_at:"2026-12-28T00:00:00Z"}).matched,false))
test("offer ends early",()=>assert.equal(check({expires_at:"2027-01-01T00:00:00Z"}).matched,false))
test("coupon usage exhausted",()=>assert.equal(check({coupons:[{code:"DEMO15",usage_limit:1,times_used:1}]}).matched,false))
test("duplicate code",()=>assert.equal(assessStorePromotion([{promotion:offer},{promotion:offer}],expected,now).matched,false))
test("invalid schema",()=>assert.throws(()=>assessStorePromotion({},expected,now)))
