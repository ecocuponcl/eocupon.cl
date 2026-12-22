import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import test from "node:test"
import { POST } from "../../app/api/emailoctopus/webhook/route.ts"
import { deliverMarketing } from "../../lib/connect/omnisend.ts"
import { seal } from "../../lib/connect/providers.ts"
import { db } from "../../lib/connect/service.ts"

process.env.NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:54327"
process.env.SUPABASE_SERVICE_ROLE_KEY="fixture"
process.env.CONNECT_KEY=Buffer.alloc(32,8).toString("base64")

test("EmailOctopus simulado, firma, baja, reintento y repetición",async t=>{
  const secret=crypto.randomUUID()
  process.env.EMAILOCTOPUS_WEBHOOK_SECRET=secret
  const body=JSON.stringify([{id:"fixture",type:"email.unsubscribed",contact_email_address:"TEST@example.invalid"}])
  const signature="sha256="+createHmac("sha256",secret).update(body).digest("hex")
  const send=value=>POST(new Request("http://localhost/api/emailoctopus/webhook",{
    method:"POST",body,headers:{"emailoctopus-signature":value}
  }))
  const attempts=[]
  t.mock.method(global,"fetch",async(url,init)=>{
    assert.equal(new URL(url).searchParams.get("email"),"eq.test@example.invalid")
    attempts.push(JSON.parse(init.body))
    if(attempts.length===1) return Response.json({message:"fixture"},{status:400})
    return new Response(null,{status:204})
  })
  assert.equal((await send("invalid")).status,401)
  assert.equal(attempts.length,0)
  assert.equal((await send(signature)).status,500)
  assert.equal((await send(signature)).status,200)
  assert.equal((await send(signature)).status,200)
  assert.deepEqual(attempts,[1,2,3].map(()=>({eo_status:"email.unsubscribed"})))
})

test("Omnisend simulado, consentimiento retirado, envío incierto y reintentos acotados",async t=>{
  let consent=null,kind="activated",attempts=0,calls=0
  const states=[]
  t.mock.method(global,"fetch",async(url,init)=>{
    const {pathname,hostname}=new URL(url)
    if(hostname==="api.omnisend.com"){calls++;return Response.json({},{status:429})}
    if(pathname.endsWith("/marketing_events")){
      const {state}=JSON.parse(init.body)
      if(state==="sending") return Response.json([{instance_id:"i",account_id:"a",kind,attempts}])
      states.push(state)
      return new Response(null,{status:204})
    }
    if(pathname.endsWith("/coupon_instances")) return Response.json({
      consumer_email:"test@example.invalid",consumer_name:"Test",email_marketing_opted_in_at:consent,
      coupons:{user_id:"o",coupon_code:"TEST"}
    })
    if(pathname.endsWith("/connect_accounts")) return Response.json({
      owner_id:"o",provider:"omnisend",external_id:"e",secret:seal({token:"fixture"},"o:omnisend:e")
    })
    throw Error(pathname)
  })
  await deliverMarketing(db(),"1")
  assert.equal(calls,0)
  consent=new Date().toISOString()
  await deliverMarketing(db(),"2")
  kind="redeemed"
  await deliverMarketing(db(),"3")
  attempts=4
  await deliverMarketing(db(),"3")
  assert.deepEqual(states,["cancelled","review","pending","review"])
  assert.equal(calls,3)
})
