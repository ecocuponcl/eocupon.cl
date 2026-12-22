import { recordAuthorizedAction } from "../agent-access"
import { creativePermission } from "../agent-permissions"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { SITE_URL } from "@/lib/site-url"
import { randomBytes, randomUUID } from "node:crypto"
import { background, fingerprint, formats, hash, normalize, publishable, render } from "./renderer"

function fail(status:number, error="Recurso no disponible"):never {
  throw Response.json({error},{status})
}
function uuid(value:unknown) {
  if(typeof value!=="string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) fail(400)
  return value
}
export async function creative(req:Request, path:string[]) {
  const [action,id,mode] = path
  const cap = Number(process.env.CREATIVE_MONTHLY_LIMIT)
  if(process.env.VERCEL_ENV==="production" && process.env.CREATIVE_PROVIDER==="demo") fail(503)
  if(process.env.CREATIVE_ENABLED!=="true" || !Number.isSafeInteger(cap) || cap<1) fail(404)
  const db = createAdminClient()
  if(!db) fail(503)
  const storage = db.storage.from("creative-private")
  const post = req.method==="POST"
  if(post && req.headers.get("origin")!==new URL(req.url).origin) fail(403)
  const publicRead = !post && action==="public"
  const auth = req.headers.get("authorization")
  const bearer = auth?.startsWith("Bearer ") ? auth.slice(7) : null
  if (auth && (!bearer || process.env.ECOCUPON_MCP_ENABLED !== "true")) fail(401)
  const user = publicRead ? null : bearer
    ? (await db.auth.getUser(bearer)).data.user
    : (await (await createClient()).auth.getUser()).data.user
  if(!publicRead && !user) fail(401)
  if (bearer && user && !await recordAuthorizedAction(bearer,user.id,creativePermission(action,mode,post),
    "creative:"+action.slice(0,24)+":"+(mode??"").slice(0,24))) fail(403)
  const owner = user?.id
  async function coupon(c:string,u:string) {
    const {data} = await db!.from("coupons")
      .select("id,business_name,title,discount_percentage,description,conditions,coupon_code,logo_url,is_public,expires_campaign_at,redemption_period")
      .eq("id",uuid(c)).eq("user_id",u).maybeSingle()
    if(!data) fail(404)
    return data
  }
  async function put(key:string,bytes:Buffer) {
    const {error}=await storage.upload(key,bytes,{contentType:"image/png"})
    if(error) fail(503)
  }
  if(action==="balance" && !post) {
    const {count,error}=await db.from("creative_usage").select("*",{count:"exact",head:true})
      .eq("owner_id",owner).eq("period",new Date().toISOString().slice(0,7)+"-01")
    if(error) fail(503)
    return Response.json({remaining:Math.max(0,cap-(count??0)),demo:process.env.CREATIVE_PROVIDER==="demo"})
  }
  if(action==="photos" && post) {
    const size=Number(req.headers.get("content-length"))
    if(!size || size>10*1024*1024) fail(413,"Máximo 10 MiB")
    await coupon(id,owner!)
    const bytes=await normalize(Buffer.from(await req.arrayBuffer()),req.headers.get("content-type")||"")
      .catch(()=>fail(415,"Usa JPEG, PNG o WebP estático de hasta 24 MP"))
    const photoId=randomUUID()
    const key=owner+"/"+photoId+".png"
    await put(key,bytes)
    const {error}=await db.from("creative_photos").insert({id:photoId,path:key,owner_id:owner,coupon_id:id})
    if(error){await storage.remove([key]);fail(503)}
    return Response.json({photoId},{status:201})
  }
  if(action==="generations" && post && !id) {
    const {photoId}=await req.json()
    const k=uuid(req.headers.get("Idempotency-Key"))
    const {data:photo}=await db.from("creative_photos").select("*").eq("id",uuid(photoId)).eq("owner_id",owner).single()
    if(!photo) fail(404)
    const offer=await coupon(photo.coupon_id,owner!)
    if(process.env.CREATIVE_PROVIDER!=="demo" && !(process.env.CREATIVE_PROVIDER_KEY && process.env.CREATIVE_PROVIDER_URL)) fail(503)
    const {data:job,error}=await db.rpc("reserve_creative",{u:owner,c:offer.id,p:photoId,k,h:fingerprint(offer),cap})
    if(error) fail(503)
    if(job.error) fail(job.error,job.error===429?"Cuota mensual agotada":"Revisa la oferta")
    if(job.fresh) {
      let uncertain=false
      const uploaded:string[]=[]
      try {
        const {data}=await storage.download(photo.path)
        if(!data) fail(503)
        const product=Buffer.from(await data.arrayBuffer())
        uncertain=true
        const base=await background(job.id)
        uncertain=false
        const pieces=[]
        for(const [format,height] of Object.entries(formats)) {
          const key=owner+"/"+job.id+"/"+format+".png"
          await put(key,await render(offer,product,base,height,SITE_URL))
          uploaded.push(key)
          pieces.push({generation_id:job.id,format,path:key})
        }
        if((await db.rpc("finish_creative",{p_job:job.id,p_owner:owner,p_pieces:pieces})).error) fail(503)
      } catch {
        const result=await db.from("creative_generations").update({status:uncertain?"reconciling":"failed"})
          .eq("id",job.id).eq("status","pending").select("id")
        if(!uncertain && result.data?.length) {
          const cleanup=await Promise.all([db.from("creative_usage").delete().eq("generation_id",job.id),
            ...(uploaded.length?[storage.remove(uploaded)]:[])])
          if(cleanup.some(r=>r.error)) console.error("[creative] limpieza pendiente",job.id)
        }
        fail(503,uncertain?"Proveedor pendiente de conciliación":"No se completaron los formatos")
      }
    }
    if(!job.fresh && !["ready","saved"].includes(job.status)) fail(409,"Generación en estado "+job.status)
    return Response.json({id:job.id,remaining:job.fresh?job.remaining-1:job.remaining})
  }
  let pieceId:string|undefined
  if(publicRead) {
    const {data}=await db.from("creative_links").select("piece_id").eq("token_hash",hash(id))
      .is("revoked_at",null).gt("expires_at",new Date().toISOString()).single()
    if(!data) fail(404)
    pieceId=data.piece_id
  } else if(action==="pieces") pieceId=uuid(id)
  else if(action!=="generations") fail(404)
  const piece=pieceId?(await db.from("coupon_creatives").select("*").eq("id",pieceId).single()).data:null
  if(pieceId && !piece) fail(404)
  const {data:g}=await db.from("creative_generations").select("*").eq("id",piece?.generation_id??uuid(id)).single()
  if(!g || (!publicRead && g.owner_id!==owner) || (publicRead && g.status!=="saved")) fail(404)
  const offer=await coupon(g.coupon_id,g.owner_id)
  if(fingerprint(offer)!==g.offer_hash) fail(409,"Cambió la oferta. Vuelve a generar.")
  const live=publishable(offer)
  if(!["ready","saved"].includes(g.status)) fail(409,"Generación en estado "+g.status)
  if(!piece) {
    if(post && mode==="save"){
      if((await db.from("creative_generations").update({status:"saved"}).eq("id",g.id)).error) fail(503)
    } else if(post) fail(404)
    const {data}=await db.from("coupon_creatives").select("id,format").eq("generation_id",g.id)
    if(data?.length!==3) fail(503)
    return Response.json({pieces:data,live,saved:post||g.status==="saved"})
  }
  if(post && mode==="revoke") {
    if((await db.from("creative_links").update({revoked_at:new Date().toISOString()}).eq("piece_id",piece.id)).error) fail(503)
    return Response.json({ok:true})
  }
  if(!live && (publicRead || post || mode!=="preview")) fail(409)
  if(post){
    if(mode!=="links" || g.status!=="saved") fail(409)
    const token=randomBytes(32).toString("hex")
    if((await db.from("creative_links").insert({piece_id:piece.id,token_hash:hash(token)})).error) fail(503)
    return Response.json({url:SITE_URL+"/api/creative/public/"+token})
  }
  const {data}=await storage.download(piece.path)
  if(!data) fail(404)
  return new Response(data,{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store",
    "Content-Disposition":mode==="download"?"attachment; filename=ecocupon-"+piece.format+".png":"inline"}})
}
