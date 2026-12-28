import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { fileURLToPath } from "node:url"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
const client=new Client({name:"ecocupon-check",version:"1"})
try {
  await client.connect(new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL("./server.mjs",import.meta.url)),"--demo"]}))
  const {tools}=await client.listTools()
  assert.equal(tools.length,14)
  const names=new Set(tools.map(t=>t.name))
  const expected=["list_coupons","get_metrics","create_coupon","get_balance","upload_photo",
    "create_photo_reference","register_import","import_photo","generate_creative","get_creative",
    "preview_creative","save_creative","share_creative","revoke_creative"]
  for(const name of expected) assert(names.has(name),"Falta la herramienta "+name)
  const call=async (name,args={})=>{
    const response=await client.callTool({name,arguments:args})
    assert(!response.isError,name)
    return response.content
  }
  const json=async (...args)=>JSON.parse((await call(...args))[0].text)
  const {coupons,samplePhotoId}=await json("list_coupons")
  console.log("DEMO ·",tools.length,"herramientas ·",coupons[0].title,coupons[0].discount_percentage+"%")
  const draft=await json("create_coupon",{title:"Café",business_name:"Cafetería Demo",discount_percentage:10,coupon_code:"CAFE10"})
  assert.equal(draft.is_public,false)
  const metrics=await json("get_metrics",{couponId:draft.id})
  assert.equal(metrics.redemptions,0)
  const reference=await json("create_photo_reference",{couponId:draft.id})
  assert.match(reference.uploadUrl,/^https:\/\//)
  const registered=await json("register_import",{couponId:draft.id,photoId:reference.photoId})
  assert.equal(registered.ok,true)
  await json("upload_photo",{couponId:draft.id,mime:"image/png",base64:"iVBORw0KGgo="})
  const imported=await json("import_photo",{couponId:draft.id,mime:"image/png",base64:"iVBORw0KGgo="})
  assert.ok(imported.photoId)
  const params={photoId:reference.photoId,requestId:randomUUID()}
  const {id}=await json("generate_creative",params)
  assert.equal((await json("generate_creative",params)).id,id)
  assert.equal((await json("get_balance")).remaining,4)
  const {pieces}=await json("get_creative",{generationId:id})
  assert.equal(pieces.length,3)
  const piece={pieceId:pieces[0].id}
  assert.equal((await call("preview_creative",piece))[1].mimeType,"image/png")
  await json("save_creative",{generationId:id})
  assert((await json("share_creative",piece)).url.startsWith("https://example.invalid/"))
  await json("revoke_creative",piece)
  console.log(tools.length+"/"+tools.length+" operaciones simuladas, incluida la referencia firmada, el registro de importación y la importación base64. Sin llamadas a producción ni a proveedores de IA.")
} finally {await client.close()}
