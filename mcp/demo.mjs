import QRCode from "qrcode"
import {randomUUID} from "node:crypto"

const sample = "313d9247-aec5-42f9-97e1-a968ce8fd401"
const coupons = [{id:sample,title:"Taladro inalámbrico",business_name:"Ferretería Demo",
  discount_percentage:15,coupon_code:"TALLER15",is_public:true,expires_campaign_at:null}]
const generations = new Map()
const requests = new Map()
const photos = new Set([sample])
const pieces = new Map()

export async function demo(path, body, headers) {
  const url = new URL(path,"http://localhost")
  const [, , ,action,id,mode] = url.pathname.split("/")
  const result = value => ({content:[{type:"text",text:JSON.stringify({demo:true,...value})}]})
  const fail = message => ({...result({error:message}),isError:true})
  if(action==="coupons"){
    if(body){
      const draft={...body,id:randomUUID(),is_public:false}
      coupons.push(draft)
      return result(draft)
    }
    const key=url.searchParams.get("id")
    if(key) return coupons.some(c=>c.id===key) ? result({id:key,views:key===sample?32:0,shares_count:key===sample?4:0,redemptions:key===sample?2:0}) : fail("Cupón desconocido")
    const offset=Number(url.searchParams.get("offset"))
    return result({coupons:coupons.slice(offset,offset+25),samplePhotoId:sample})
  }
  if(action==="balance") return result({remaining:5-requests.size})
  if(action==="upload-urls" && coupons.some(c=>c.id===id)){
    const photoId=randomUUID()
    photos.add(photoId)
    return result({photoId, uploadUrl:"https://example.invalid/upload/"+photoId, simulation:"URL firmada ficticia"})
  }
  if(action==="imports"){
    if(mode==="complete"){
      if(!photos.has(id)) return fail("Importación desconocida")
      return result({photoId:id, ok:true})
    }
    if(!coupons.some(c=>c.id===id)) return fail("Cupón desconocido")
    const photoId=randomUUID()
    photos.add(photoId)
    return result({photoId, simulation:"Importación simulada. No se conserva el archivo."})
  }
  if(action==="photos" && coupons.some(c=>c.id===id)){
    const photoId=randomUUID()
    photos.add(photoId)
    return result({photoId,simulation:"Foto simulada. No se conserva el archivo."})
  }
  if(action==="generations" && !id){
    if(!photos.has(body.photoId)) return fail("Foto desconocida")
    const key=headers["Idempotency-Key"]
    if(requests.has(key)) return requests.get(key).photoId===body.photoId ? result({id:requests.get(key).id}) : fail("Conflicto de clave")
    if(requests.size>=5) return fail("Saldo demo agotado")
    const job={id:randomUUID(),saved:false,live:false,pieces:["square","feed","story"].map(format=>({id:randomUUID(),format}))}
    requests.set(key,{photoId:body.photoId,id:job.id})
    generations.set(job.id,job)
    for(const piece of job.pieces) pieces.set(piece.id,job)
    return result({id:job.id,remaining:5-requests.size})
  }
  if(action==="generations" && generations.has(id)){
    const job=generations.get(id)
    if(mode==="save") job.saved=true
    return result(job)
  }
  if(action==="pieces" && pieces.has(id)){
    if(mode==="preview"){
      const png=await QRCode.toBuffer("DEMO SIN VALOR COMERCIAL "+id)
      return {content:[{type:"text",text:"QR de prueba. Sin IA ni canje real."},{type:"image",mimeType:"image/png",data:png.toString("base64")}]}
    }
    if(mode==="revoke") return result({ok:true})
    if(!pieces.get(id).saved) return fail("Guarda primero")
    return result({url:"https://example.invalid/demo/"+id,simulation:"Enlace ficticio"})
  }
  return fail("Identificador desconocido")
}
