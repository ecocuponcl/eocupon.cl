import { createClient as createAnonClient } from "@supabase/supabase-js"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { SITE_URL } from "@/lib/site-url"
import { randomBytes, randomUUID } from "node:crypto"
import { aiBackground, fingerprint, formats, hash, localBackground, normalize, publishable, render } from "./renderer"
import { readEffectivePlan } from "@/lib/plan-gate"
import type { PlanType } from "@/lib/plans"
import { validateSupabaseJwtClaims } from "@/lib/oauth/security"
import { assertPublicHttpsUrl } from "@/lib/security/url.mjs"

function fail(status:number, error="Recurso no disponible", where="creative"):never {
  throw Response.json({error},{status,headers:{"x-eco-fail":where}})
}
function uuid(value:unknown, where="uuid") {
  if(typeof value!=="string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) fail(400,"Parámetro inválido ("+where+")","uuid:"+where)
  return value
}
type PhotoSource = "upload" | "catalog" | "import"
type GenerationMode = "compose" | "ai"

export async function creative(req:Request, path:string[]) {
  const [action,id,mode] = path
  const cap = Number(process.env.CREATIVE_MONTHLY_LIMIT)
  if(process.env.CREATIVE_ENABLED!=="true" || !Number.isSafeInteger(cap) || cap<1) fail(404,"Creative no está habilitado en este entorno")
  const db = createAdminClient()
  if(!db) fail(503,"Servicio no disponible","creative:db")
  const storage = db.storage.from("creative-private")
  const post = req.method==="POST"
  const reqOrigin = new URL(req.url).origin
  const siteOrigin = new URL(SITE_URL).origin
  const originHeader = req.headers.get("origin")
  const auth = req.headers.get("authorization")
  const bearer = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null
  if (auth && (!bearer || process.env.ECOCUPON_MCP_ENABLED !== "true")) fail(401)
  // CSRF estricto para sesiones por cookie; con Bearer no se exige Origin (clientes
  // CLI/MCP no lo envían), pero si llega un Origin ajeno se rechaza igualmente.
  if (post && !bearer && originHeader !== reqOrigin && originHeader !== siteOrigin) fail(403,"La solicitud no proviene del sitio autorizado. Recarga EcoCupon e inténtalo nuevamente.")
  if (post && bearer && originHeader !== null && originHeader !== reqOrigin && originHeader !== siteOrigin) fail(403,"Origen no autorizado")
  const publicRead = !post && ["public","cover-photo","cover-piece"].includes(action)
  let user = null
  if (!publicRead) {
    if (bearer) {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
      const claims = validateSupabaseJwtClaims(bearer, `${supabaseUrl}/auth/v1`)
      if (!claims.ok) fail(401, claims.reason)
      const { data } = await db.auth.getUser(bearer)
      if (!data.user || data.user.id !== claims.payload.sub) fail(401)
      if (claims.isOAuthClient) {
        const anonDb = createAnonClient(
          supabaseUrl,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          {
            global: { headers: { Authorization: `Bearer ${bearer}` } },
            auth: { persistSession: false, autoRefreshToken: false },
          },
        )
        const isChatGPT = claims.payload.client_id === "b708dc2a-b80f-4844-9475-f882802c9efa"
        const { error: consentError } = isChatGPT
          ? await anonDb.rpc("mcp_chatgpt_read_v1", { operation: "get_account" })
          : await anonDb.rpc("mcp_oauth_catalog_v1", { p_provider: "jumpseller", p_offset: 0, p_size: 1 })
        if (consentError) fail(401, "Consent OAuth revocado o expirado.")
      }
      user = data.user
    } else {
      user = (await (await createClient()).auth.getUser()).data.user
    }
  }
  if(!publicRead && !user) fail(401,"Inicia sesión para preparar la pieza gráfica")
  const owner = user?.id

  // El plan efectivo se resuelve en servidor para cada acción: los asistentes
  // externos no pueden saltarse el gate enviando encabezados propios.
  const plan: PlanType | null = owner
    ? await readEffectivePlan(db as Parameters<typeof readEffectivePlan>[0], owner)
    : null
  const rank: Record<PlanType, number> = { free: 0, pro: 1, business: 2, agencia: 3 }
  const requirePlan = (minimum: PlanType, message: string) => {
    if (plan === null || rank[plan] < rank[minimum]) fail(403, message)
  }
  const aiConfigured = Boolean(process.env.CREATIVE_PROVIDER_URL && process.env.CREATIVE_PROVIDER_KEY)

  async function coupon(c:string,u:string) {
    const {data,error} = await db!.from("coupons")
      .select("id,business_name,title,discount_percentage,description,conditions,coupon_code,logo_url,is_public,expires_campaign_at,redemption_period")
      .eq("id",uuid(c,"coupon-id")).eq("user_id",u).maybeSingle()
    // Un fallo de la consulta no es lo mismo que un cupón inexistente o ajeno.
    if(error) {
      console.warn("[creative] coupon lookup failed", { code: error.code })
      fail(503,"No se pudo consultar el cupón. Intenta nuevamente.")
    }
    if(!data) fail(404,"Cupón no disponible para esta cuenta")
    return data
  }
  // Precio de referencia cuando el cupón está vinculado a un producto del
  // catálogo conectado del mismo comercio. El precio promocional se calcula
  // con el descuento exacto del cupón: la pieza nunca anuncia otra condición.
  async function priceText(couponId: string, ownerId: string, discount: number) {
    const { data: offer } = await db!
      .from("connect_offers")
      .select("product_id")
      .eq("coupon_id", couponId)
      .maybeSingle()
    if (!offer?.product_id) return null
    const { data: product } = await db!
      .from("connect_products")
      .select("price,discount_price")
      .eq("id", offer.product_id)
      .maybeSingle()
    const value = product?.discount_price ?? product?.price ?? null
    if (typeof value !== "number" || !Number.isFinite(value)) return null
    const clp = (n: number) => "$" + new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 }).format(n)
    const pct = Number.isInteger(discount) && discount > 0 && discount < 100 ? discount : null
    return pct
      ? `Antes ${clp(value)} → Ahora ${clp(Math.round(value * (1 - pct / 100)))}`
      : clp(value)
  }
  async function put(key:string,bytes:Buffer) {
    const {error}=await storage.upload(key,bytes,{contentType:"image/png"})
    if(error) fail(503,"Servicio no disponible","creative:storage")
  }
  async function storePhoto(source:PhotoSource, bytes:Buffer, couponId:string) {
    const photoId=randomUUID()
    const key=owner+"/"+photoId+".png"
    await put(key,bytes)
    const {error}=await db!.from("creative_photos").insert({id:photoId,path:key,owner_id:owner,coupon_id:couponId,source})
    if(error){await storage.remove([key]);fail(503,"No se pudo registrar la foto","creative:photo-insert")}
    return photoId
  }
  async function readPhotoBuffer(path:string) {
    const {data}=await storage.download(path)
    if(!data) fail(404)
    return Buffer.from(await data.arrayBuffer())
  }
  async function importBytes(bytes:Buffer, mime:string, source:PhotoSource, couponId:string) {
    await coupon(couponId,owner!)
    const normalized=await normalize(bytes,mime).catch(()=>
      fail(415,"Usa JPEG, PNG o WebP estático de hasta 24 MP"))
    return storePhoto(source,normalized,couponId)
  }

  // Publicar una foto o un diseño terminado como portada no genera ni consume créditos.
  // La referencia de la oferta es la autorización pública; revocarla retira el acceso.
  if (action === "cover-photo" || action === "cover-piece") {
    const coverId = uuid(id,"cover")
    let ownerId: string, couponId: string, objectPath: string
    let offerHash: string | null = null
    if (action === "cover-photo") {
      const {data: photo} = await db.from("creative_photos").select("owner_id,coupon_id,path,source").eq("id",coverId).maybeSingle()
      if (!photo || !["import","upload","catalog"].includes(photo.source)) fail(404)
      ownerId = photo.owner_id; couponId = photo.coupon_id; objectPath = photo.path
    } else {
      const {data: piece} = await db.from("coupon_creatives").select("generation_id,path").eq("id",coverId).maybeSingle()
      if (!piece) fail(404)
      const {data: generation} = await db.from("creative_generations").select("owner_id,coupon_id,offer_hash,status").eq("id",piece.generation_id).maybeSingle()
      if (!generation || generation.status !== "saved") fail(404)
      ownerId = generation.owner_id; couponId = generation.coupon_id; objectPath = piece.path; offerHash = generation.offer_hash
    }
    if (post && (bearer || ownerId !== owner)) fail(403)
    const offer = await coupon(couponId,ownerId)
    const currentHash = fingerprint(offer)
    const coverPath = "/api/creative/" + action + "/" + coverId + "/" + currentHash
    if (!post && mode !== currentHash) fail(404)
    if (!objectPath.startsWith(ownerId + "/") || (offerHash && fingerprint(offer) !== offerHash)) fail(404)
    if (!publishable(offer)) {
      if (post) fail(409,"Guarda la pieza en privado. La portada pública requiere una promoción publicada y vigente.")
      fail(404)
    }
    if (post) {
      requirePlan("pro","Las portadas requieren el plan Instagram o superior.")
      const result = await db.from("coupons").update({generated_image_url:coverPath}).eq("id",couponId).eq("user_id",ownerId).eq("is_public",true).select("id").maybeSingle()
      if (result.error || !result.data) fail(503)
      return Response.json({url:coverPath})
    }
    const {data: current} = await db.from("coupons").select("generated_image_url").eq("id",couponId).eq("user_id",ownerId).maybeSingle()
    if (current?.generated_image_url !== coverPath) fail(404)
    const {data} = await storage.download(objectPath)
    if (!data) fail(404)
    return new Response(data,{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}})
  }

  if(action==="balance" && !post) {
    const {count,error}=await db.from("creative_usage").select("*",{count:"exact",head:true})
      .eq("owner_id",owner).eq("period",new Date().toISOString().slice(0,7)+"-01")
    if(error) fail(503,"Servicio no disponible","creative:storage")
    return Response.json({
      remaining:Math.max(0,cap-(count??0)),
      plan,
      ai_available:aiConfigured,
      // Sin proveedor de pago configurado la única modalidad es la composición
      // automática local, que no consume IA.
      local_composition:true,
    })
  }

  // ── Fotografía propia (web) ────────────────────────────────────────────────
  if(action==="photos" && post) {
    requirePlan("pro","Las piezas gráficas requieren el plan Instagram o superior.")
    const bytes=Buffer.from(await req.arrayBuffer())
    if(!bytes.byteLength || bytes.byteLength>10*1024*1024) fail(413,"Máximo 10 MiB","creative:photos-size")
    const photoId=await importBytes(
      bytes,
      req.headers.get("content-type")||"",
      "upload", uuid(id,"photos-coupon"))
    return Response.json({photoId},{status:201})
  }

  // ── Imagen aportada desde fuera (asistente del comercio, web) ──────────────
  if(action==="imports" && post && id && mode!=="complete") {
    requirePlan("pro","Las piezas gráficas requieren el plan Instagram o superior.")
    const bytes=Buffer.from(await req.arrayBuffer())
    if(!bytes.byteLength || bytes.byteLength>10*1024*1024) fail(413,"Máximo 10 MiB","creative:imports-size")
    const photoId=await importBytes(
      bytes,
      req.headers.get("content-type")||"",
      "import", uuid(id,"imports-coupon"))
    return Response.json({photoId},{status:201})
  }

  // ── URL de carga firmada para clientes MCP ─────────────────────────────────
  if(action==="upload-urls" && post) {
    requirePlan("pro","Las piezas gráficas requieren el plan Instagram o superior.")
    await coupon(uuid(id,"uploadurls-coupon"),owner!)
    const photoId=randomUUID()
    const key=owner+"/"+photoId+".png"
    const {data,error}=await db.storage.from("creative-private").createSignedUploadUrl(key)
    if(error || !data?.token || !data.signedUrl) fail(503,"No se pudo autorizar la carga")
    return Response.json({
      photoId,
      upload:{url:data.signedUrl,path:key,token:data.token,expiresIn:3600},
      // Recorrido alternativo cuando el cliente MCP no puede transferir archivos.
      webFallback:SITE_URL+"/dashboard/mis-cupones",
    },{status:201})
  }

  // ── Registro de la imagen ya subida con la URL firmada ─────────────────────
  if((action==="imports" || action==="photos") && post && id && mode==="complete") {
    requirePlan("pro","Las piezas gráficas requieren el plan Instagram o superior.")
    const photoId=uuid(id,"register-photo")
    const key=owner+"/"+photoId+".png"
    const body=await req.json().catch(()=>null)
    const couponId=uuid(body?.couponId,"register-coupon")
    await coupon(couponId,owner!)
    const {data:existing}=await db.from("creative_photos").select("id").eq("id",photoId).eq("owner_id",owner).maybeSingle()
    if(existing) return Response.json({photoId})
    const {data:listed,error:listError}=await db.storage.from("creative-private").list(owner,{search:photoId+".png"})
    if(listError || !listed?.some(f=>f.name===photoId+".png")) fail(409,"Sube primero la imagen con la URL firmada")
    const normalized=await normalize(await readPhotoBuffer(key),"image/png").catch(()=>
      fail(415,"Usa JPEG, PNG o WebP estático de hasta 24 MP"))
    await storage.remove([key])
    await put(key,normalized)
    const {error}=await db.from("creative_photos").insert({
      id:photoId,path:key,owner_id:owner,coupon_id:couponId,
      source:action==="imports"?"import":"upload"})
    if(error) fail(503,"Servicio no disponible","creative:storage")
    return Response.json({photoId},{status:201})
  }

  // ── Fotografía tomada del catálogo conectado ───────────────────────────────
  if(action==="catalog-photos" && post) {
    requirePlan("business","Elegir la fotografía del catálogo requiere el plan Jumpseller o Agencia.")
    const body=await req.json().catch(()=>null)
    const productId=uuid(body?.productId,"catalog-product")
    const couponId=uuid(body?.couponId ?? id,"catalog-coupon")
    await coupon(couponId,owner!)
    const {data:linked,error:linkError}=await db.from("connect_offers").select("product_id").eq("coupon_id",couponId).maybeSingle()
    if(linkError) fail(503,"No se pudo verificar el producto vinculado")
    if(linked && linked.product_id !== productId) fail(409,"La fotografía debe corresponder al producto vinculado")
    const {data:product}=await db.from("connect_products")
      .select("id,account_id,image_url,title")
      .eq("id",productId).maybeSingle()
    if(!product?.image_url) fail(404,"El producto no tiene fotografía")
    const {data:account}=await db.from("connect_accounts")
      .select("id,provider").eq("id",product.account_id).eq("owner_id",owner).maybeSingle()
    if(!account || account.provider!=="jumpseller") fail(404,"Producto no encontrado en tu catálogo")
    const url = await assertPublicHttpsUrl(product.image_url).catch(() =>
      fail(415,"La imagen del catálogo debe servirse desde un destino HTTPS público"))
    const response=await fetch(url,{signal:AbortSignal.timeout(30000),redirect:"error"})
    const mime = (response.headers.get("content-type") || "").split(";")[0]?.trim().toLowerCase()
    if(!response.ok || !mime.startsWith("image/") || Number(response.headers.get("content-length")||0)>10*1024*1024) fail(415,"No se pudo descargar la imagen del catálogo")
    const bytes=Buffer.from(await response.arrayBuffer())
    const photoId=await importBytes(bytes,response.headers.get("content-type")||"","catalog",couponId)
    return Response.json({photoId},{status:201})
  }

  if(action==="generations" && post && !id) {
    const body=await req.json().catch(()=>null)
    const photoId=body?.photoId
    const accent = typeof body?.accent === "string" && /^#[0-9a-f]{6}$/i.test(body.accent) ? body.accent : "#18283c"
    const requestedMode:GenerationMode = body?.mode === "ai" ? "ai" : "compose"
    requirePlan("pro","Las piezas gráficas requieren el plan Instagram o superior.")
    if(requestedMode==="ai" && !aiConfigured)
      fail(503,"La generación con IA no está habilitada en este servidor. Usa la composición automática.")
    const k=uuid(req.headers.get("Idempotency-Key"),"idempotency")
    const {data:photo}=await db.from("creative_photos").select("*").eq("id",uuid(photoId,"generation-photo")).eq("owner_id",owner).single()
    if(!photo) fail(404)
    const offer=await coupon(photo.coupon_id,owner!)
    const offerForRender={...offer,price_text:await priceText(offer.id,owner!,offer.discount_percentage)}
    const {data:job,error}=await db.rpc("reserve_creative",{u:owner,c:offer.id,p:photoId,k,h:fingerprint(offer),cap,m:requestedMode})
    if(error) fail(503,"Servicio no disponible","creative:storage")
    if(job.error) fail(job.error,job.error===429?"Cuota mensual agotada":"Revisa la oferta")
    if(job.fresh) {
      let uncertain=false
      try {
        const product=await readPhotoBuffer(photo.path)
        const pieces=[]
        for(const [format,height] of Object.entries(formats)) {
          // Composición automática: fondo local derivado de la propia foto.
          // Modalidad pagada: fondo generado por el proveedor existente.
          const base=requestedMode==="ai"
            ? await aiBackground(job.id,accent)
            : await localBackground(product,height,accent)
          const key=owner+"/"+job.id+"/"+format+".png"
          await put(key,await render(offerForRender,product,base,height,SITE_URL,accent))
          pieces.push({generation_id:job.id,format,path:key})
        }
        if((await db.from("coupon_creatives").insert(pieces)).error) fail(503)
        if((await db.from("creative_generations").update({status:"ready"}).eq("id",job.id)).error) fail(503)
      } catch {
        uncertain=requestedMode==="ai"
        const result=await db.from("creative_generations").update({status:uncertain?"reconciling":"failed"})
          .eq("id",job.id).eq("status","pending").select("id")
        if(!uncertain && result.data?.length) await db.from("creative_usage").delete().eq("generation_id",job.id)
        fail(503,uncertain?"Proveedor pendiente de conciliación":"No se completaron los formatos")
      }
    }
    return Response.json({id:job.id,mode:requestedMode,remaining:Math.max(0,job.remaining-(job.fresh ? 1 : 0))})
  }
  // ── Historial de piezas generadas del cupón (panel y MCP) ──────────────────
  if(action==="history" && !post) {
    const couponId=uuid(id,"history-coupon")
    const offer=await coupon(couponId,owner!)
    const {data:gens,error:gensError}=await db.from("creative_generations")
      .select("id,status,mode,created_at")
      .eq("owner_id",owner).eq("coupon_id",couponId)
      .order("created_at",{ascending:false}).limit(10)
    if(gensError) fail(503,"No se pudo leer el historial","creative:history")
    const generationIds=(gens??[]).map(g=>g.id)
    let pieces: {id:string;generation_id:string;format:string}[]=[]
    let links: {piece_id:string;revoked_at:string|null;expires_at:string}[]=[]
    if(generationIds.length){
      const [piecesResult,linksResult]=await Promise.all([
        db.from("coupon_creatives").select("id,generation_id,format").in("generation_id",generationIds),
        db.from("creative_links").select("piece_id,revoked_at,expires_at").in("piece_id",
          (await db.from("coupon_creatives").select("id").in("generation_id",generationIds)).data?.map(p=>p.id)??[]),
      ])
      pieces=piecesResult.data??[]
      links=linksResult.data??[]
    }
    const live=publishable(offer)
    const now=Date.now()
    return Response.json({
      coupon_id:couponId,
      live,
      generations:(gens??[]).map(g=>({
        id:g.id,status:g.status,mode:g.mode,created_at:g.created_at,
        pieces:pieces.filter(p=>p.generation_id===g.id).map(p=>({
          id:p.id,format:p.format,
          preview_url:SITE_URL+"/api/creative/pieces/"+p.id+"/preview",
          download_url:live?SITE_URL+"/api/creative/pieces/"+p.id+"/download":null,
          active_link:links.some(l=>l.piece_id===p.id&&!l.revoked_at&&Date.parse(l.expires_at)>now),
        })),
      })),
    })
  }

  let pieceId:string|undefined
  if(publicRead) {
    const {data}=await db.from("creative_links").select("piece_id").eq("token_hash",hash(id))
      .is("revoked_at",null).gt("expires_at",new Date().toISOString()).single()
    if(!data) fail(404)
    pieceId=data.piece_id
  } else if(action==="pieces") pieceId=uuid(id,"piece")
  else if(!["generations","photos","imports","upload-urls","catalog-photos"].includes(action?? "")) fail(404)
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
    return Response.json({pieces:data,live,saved:post||g.status==="saved",mode:g.mode})
  }
  if(post && mode==="revoke") {
    if((await db.from("creative_links").update({revoked_at:new Date().toISOString()}).eq("piece_id",piece.id)).error) fail(503)
    return Response.json({ok:true})
  }
  if(!live && (publicRead || post || mode!=="preview")) fail(409,"La pieza es un borrador: comparte solo cuando la promoción esté publicada y vigente","creative:live-gate")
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

