import { test } from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { fileURLToPath } from "node:url"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"

const id="c12abb05-673b-47b0-baa7-18b91966baed"
async function connect(t,env={}) {
  const client=new Client({name:"eco-test",version:"1"})
  await client.connect(new StdioClientTransport({
    command:process.execPath,args:[fileURLToPath(new URL("./server.mjs",import.meta.url))],env
  }))
  t.after(()=>client.close())
  return client
}

test("read-only and fail closed without credentials",async t=>{
  const client=await connect(t)
  const tools=(await client.listTools()).tools
  assert.equal(tools.length,5)
  assert(tools.every(tool=>tool.annotations.readOnlyHint))
  assert((await client.callTool({name:"list_coupons",arguments:{}})).isError)
})

test("stdio, scopes, parameter validation, headers and image transport",async t=>{
  const calls=[]
  const api=createServer((req,res)=>{
    calls.push([req.url,req.headers.authorization,req.headers["idempotency-key"]])
    if(req.url.endsWith("/preview")) return res.writeHead(200,{"Content-Type":"image/png"}).end("png")
    if(req.url.endsWith("/links")) return res.writeHead(403).end("private error")
    res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({id}))
  })
  await new Promise(resolve=>api.listen(0,"127.0.0.1",resolve))
  t.after(()=>api.close())
  const client=await connect(t,{ECOCUPON_URL:"http://127.0.0.1:"+api.address().port,
    ECOCUPON_ACCESS_TOKEN:"test-only",ECOCUPON_SCOPES:"draft,generate,share"})
  assert.equal((await client.listTools()).tools.length,14)
  const call=(name,args)=>client.callTool({name,arguments:args})
  assert((await call("get_metrics",{couponId:"../other"})).isError)
  assert((await call("create_coupon",{title:"A",business_name:"B",coupon_code:"ABC",discount_percentage:101})).isError)
  assert.equal(calls.length,0)
  await call("list_coupons",{})
  assert.deepEqual(calls[0],["/api/mcp/coupons?offset=0","Bearer test-only",undefined])
  await call("generate_creative",{photoId:id,requestId:id})
  assert.equal(calls[1][2],id)
  // La composición automática es el modo por defecto; la generación pagada es explícita.
  await call("generate_creative",{photoId:id,requestId:id,mode:"compose"})
  await call("create_photo_reference",{couponId:id})
  await call("register_import",{couponId:id,photoId:id})
  await call("import_photo",{couponId:id,mime:"image/png",base64:"aGVsbG8="})
  assert.equal(calls.at(-4)[0],"/api/creative/generations")
  assert.equal(calls.at(-4)[2],id)
  assert.equal(calls.at(-3)[0],"/api/creative/upload-urls/"+id)
  assert.equal(calls.at(-2)[0],"/api/creative/imports/"+id+"/complete")
  assert.equal(calls.at(-1)[0],"/api/creative/imports/"+id)
  assert.equal((await call("preview_creative",{pieceId:id})).content[0].type,"image")
  const denied=await call("share_creative",{pieceId:id})
  assert(denied.isError)
  assert(!JSON.stringify(denied).includes("private error"))
})
