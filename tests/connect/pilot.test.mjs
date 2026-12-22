import test from "node:test"
import assert from "node:assert/strict"
import { identity, seal } from "../../lib/connect/providers.ts"
import { sync, publish } from "../../lib/connect/service.ts"
import { publoraAction } from "../../lib/publora/service.ts"
import { SITE_URL } from "../../lib/site-url.ts"
import { fingerprint } from "../../lib/creative/offer.ts"

process.env.CONNECT_KEY=Buffer.alloc(32,5).toString("base64")
process.env.NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:54327"
process.env.SUPABASE_SERVICE_ROLE_KEY="fixture"
const owner=crypto.randomUUID()
function account(provider) {
  return {id:crypto.randomUUID(),owner_id:owner,external_id:"123",provider,
    secret:seal({token:"sk_test.mock-credential-00001"},owner+":"+provider+":123")}
}
const offer={id:crypto.randomUUID(),title:"Pastillas",business_name:"Taller",
  discount_percentage:15,coupon_code:"TEST",is_public:true,expires_campaign_at:null}
const ok=()=>new Response(null,{status:204})

test("Jumpseller simulado, tienda, dos páginas y fallo antes de eliminar ausentes",async t=>{
  const a=account("jumpseller")
  const sizes=[]
  let fail=true,deletes=0
  t.mock.method(global,"fetch",async(url,init)=>{
    const {pathname,searchParams}=new URL(url)
    if(pathname.endsWith("/store/info.json")) return Response.json({store:{id:123,code:"123"}})
    if(pathname.endsWith("/products.json")){
      assert.equal(searchParams.get("limit"),"100")
      if(searchParams.get("page")==="1")
        return Response.json(Array.from({length:100},(_,i)=>({product:{id:i+1,name:"SKU"+i}})))
      if(fail) return Response.json({},{status:502})
      return Response.json([{product:{id:101,name:"Filtro",variants:[{id:1},{id:2}]}}])
    }
    if(pathname.endsWith("/connect_products")){
      if(init.method==="DELETE"){
        assert.equal(searchParams.get("account_id"),"eq."+a.id)
        deletes++
      } else sizes.push(JSON.parse(init.body).length)
    }
    if(pathname.endsWith("/connect_accounts") && searchParams.has("select")) return Response.json([a])
    return ok()
  })
  await assert.rejects(identity("jumpseller",{storeId:"456",token:"fixture"}),/tienda/)
  await assert.rejects(sync(a),/proveedor/)
  assert.equal(deletes,0)
  fail=false
  await sync(a)
  assert.equal(deletes,1)
  assert.deepEqual(sizes,[100,100,2])
})

test("Publora simulado, aprobación, Creative y respuesta incierta sin segundo envío",async t=>{
  process.env.CREATIVE_ENABLED="true"
  const a=account("publora")
  const creativeUrl=SITE_URL+"/api/creative/public/"+"a".repeat(64)
  const input={coupon:offer.id,channel:"instagram-one",approved:true,version:"v1",creativeUrl}
  let sent=0,review=false,matched=false
  t.mock.method(global,"fetch",async(url,init)=>{
    const {pathname,searchParams}=new URL(url)
    if(pathname.endsWith("/connect_accounts")) return Response.json([a])
    if(pathname.endsWith("/platform-connections")) return Response.json({connections:[{platformId:input.channel}]})
    if(pathname.endsWith("/coupons")) return Response.json([{...offer,updated_at:"v1"}])
    if(pathname.endsWith("/creative_links")){
      const prefix="coupon_creatives.creative_generations."
      assert.equal(searchParams.get(prefix+"owner_id"),"eq."+owner)
      assert.equal(searchParams.get(prefix+"coupon_id"),"eq."+offer.id)
      assert.equal(searchParams.get(prefix+"offer_hash"),"eq."+fingerprint(offer))
      return Response.json(matched?[{piece_id:"piece"}]:[])
    }
    if(pathname.endsWith("/publora_posts")){
      if(init.method==="PATCH"){
        review=JSON.parse(init.body).delivery==="review"
        return ok()
      }
      if(review) return Response.json({code:"23505"},{status:409})
      return Response.json({id:"reservation"})
    }
    if(pathname.endsWith("/create-post")){
      assert.deepEqual(JSON.parse(init.body).mediaUrls,[creativeUrl])
      sent++
      return Response.json({})
    }
    throw Error(pathname)
  })
  for(const patch of [{approved:false},{channel:"other"},{creativeUrl:"https://example.invalid/"},{}])
    await assert.rejects(publoraAction(owner,"publish",{...input,...patch}),e=>[400,409].includes(e.status))
  assert.equal(sent,0)
  matched=true
  await assert.rejects(publoraAction(owner,"publish",input),/revisión/)
  assert.ok(review)
  await assert.rejects(publoraAction(owner,"publish",input),/existe/)
  assert.equal(sent,1)
})

test("Instagram simulado, respuesta ambigua queda en revisión y no sobrescribe un resultado", async t=>{
  const a=account("instagram")
  let attempts=0,review=false
  t.mock.method(global,"fetch",async(url,init)=>{
    const {pathname,searchParams}=new URL(url)
    if(pathname.endsWith("/connect_posts")){
      if(init.method==="POST") return Response.json({id:"post"})
      if(JSON.parse(init.body).status==="review") review=searchParams.get("media_id")==="is.null"
      return ok()
    }
    if(pathname.endsWith("/media")) return Response.json({id:"container"})
    if(pathname.endsWith("/container")) return Response.json({status_code:"FINISHED"})
    if(pathname.endsWith("/media_publish")) {attempts++;return Response.json({})}
    throw Error(pathname)
  })
  await assert.rejects(publish(a,offer),/Revisa Instagram/)
  assert.equal(attempts,1)
  assert.ok(review)
})
