// Solo dentro del contenedor efímero. PostgREST valida la firma de cada identidad.
import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import { setTimeout as wait } from "node:timers/promises"
const url = "http://127.0.0.1:3000/"
const encode = data => Buffer.from(JSON.stringify(data)).toString("base64url")
function token(sub, claims = {}) {
  const body = encode({alg:"HS256",typ:"JWT"})+"."+encode({
    sub,role:"authenticated",exp:Math.floor(Date.now()/1000)+120,...claims
  })
  return body+"."+createHmac("sha256",process.env.FIXTURE_KEY).update(body).digest("base64url")
}
for (let i=0;i<40;i++) {
  if (await fetch(url).then(r=>r.ok,()=>false)) break
  await wait(250)
}
async function call(jwt, path, body, status=200) {
  const r = await fetch(url+path,{
    method:body ? path.startsWith("rpc/")?"POST":"PATCH":"GET",
    headers:{authorization:"Bearer "+jwt,"Content-Type":"application/json",Prefer:"return=representation"},
    body:JSON.stringify(body)
  })
  const result = await r.json()
  assert.equal(r.status,status,JSON.stringify(result))
  return result
}
const user = n=>"10000000-0000-4000-8000-00000000000"+n
const coupon = n=>"20000000-0000-4000-8000-00000000000"+n
for (const n of [1,2]) {
  const owner=token(user(n)), other=token(user(3-n))
  const path="coupons?id=eq."+coupon(n)+"&select=id,title"
  const original=await call(owner,path)
  assert.equal(original[0].id,coupon(n))
  assert.deepEqual(await call(other,path),[])
  assert.deepEqual(await call(other,path,{title:"Denied"}),[])
  assert.deepEqual(await call(owner,path),original)
  const instances="coupon_instances?select=id&coupon_id=eq."+coupon(n)
  const [{id}]=await call(owner,instances)
  assert.deepEqual(await call(other,instances),[])
  const args={p_coupon:coupon(n),p_instance:id,p_confirm:true,p_request:crypto.randomUUID(),p_notes:null}
  assert.equal((await call(other,"rpc/redeem_coupon",args)).code,"unavailable")
  const agent=token(user(n),{client_id:crypto.randomUUID()})
  assert.deepEqual(await call(agent,path),[])
  await call(agent,"rpc/redeem_coupon",args,403)
  await call(agent,"rpc/redeem_plan_code",{p_code:"test"},403)
  await call(agent,"rpc/reset_loyalty_card",{p_instance_id:id},403)
  await call(token(user(n),{exp:1}),path,undefined,401)
}
console.log("OK PostgREST, dos comercios, JWT expirado y restricciones de agente")

const service = token(user(1), {role:"service_role"})
const generation = "coupon_creatives.creative_generations."
const query = "creative_links?select=piece_id,coupon_creatives!inner(creative_generations!inner(id))"+
  "&token_hash=eq.fixture&revoked_at=is.null&expires_at=gt."+new Date().toISOString()+
  "&"+generation+"status=eq.saved&"+generation+"offer_hash=eq.offer&"+generation+"coupon_id=eq."+coupon(1)+
  "&"+generation+"owner_id=eq."
assert.equal((await call(service,query+user(1))).length,1)
assert.deepEqual(await call(service,query+user(2)),[])
console.log("OK PostgREST, pieza guardada de Creative vinculada al comercio")
