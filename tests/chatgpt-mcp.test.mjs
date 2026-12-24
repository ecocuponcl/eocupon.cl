import test from "node:test"
import assert from "node:assert/strict"
import { createHmac, timingSafeEqual } from "node:crypto"
import { createChatGptMcp, pluginConfig, pluginResourceMetadata, validReadClaims } from "../lib/mcp/chatgpt-protocol.ts"

const resource = "https://demo.ecocupon.example/api/mcp/chatgpt"
const issuer = "https://demo-auth.example/auth/v1"
const config = { enabled: true, resource, issuer, clientId: "demo-plugin" }
const secret = "local-fixture-only-not-a-real-key"
const rows = { a: [{ id: "coupon-a", title: "A" }], b: [{ id: "coupon-b", title: "B" }] }
const claims = (sub = "a", change = {}) => ({
  sub, iss: issuer, aud: [resource, "authenticated"], client_id: config.clientId, role: "authenticated",
  ecocupon_mcp_read: true, exp: Math.floor(Date.now() / 1000) + 3600, ...change,
})
const encode = x => Buffer.from(JSON.stringify(x)).toString("base64url")
function token(sub = "a", change = {}) {
  const value = encode({ alg: "HS256" }) + "." + encode(claims(sub, change))
  return value + "." + createHmac("sha256", secret).update(value).digest("base64url")
}
function verify(t) {
  const [h,p,s] = t.split(".")
  const expected = createHmac("sha256", secret).update(h + "." + p).digest()
  const provided = Buffer.from(s, "base64url")
  if (provided.length !== expected.length || !timingSafeEqual(expected, provided)) return null
  const { sub } = JSON.parse(Buffer.from(p, "base64url"))
  return Object.hasOwn(rows, sub) ? sub : null
}
const names = ["get_account", "list_coupons", "get_coupon_metrics", "create_coupon", "publish_to_instagram", "link_jumpseller_product"]
let dispatches = 0
const deps = {
  publicTool: { name: "list_public_coupons" },
  privateTools: names.map(name => ({ name })),
  verifyToken: async t => verify(t),
  publicPost: async req => {
    const { id } = await req.json()
    assert.equal(req.headers.has("authorization"), false)
    return Response.json({ jsonrpc:"2.0", id, result: { structuredContent: { coupons:[{title:"Pública"}] } } })
  },
  privatePost: async req => {
    dispatches++
    const {id, params} = await req.json()
    const sub = verify(req.headers.get("authorization").slice(7))
    assert.ok(sub)
    const data = params.name === "get_account" ? { user_id: sub } :
      params.name === "get_coupon_metrics" ? rows[sub].find(r=>r.id === params.arguments.coupon_id) ?? null : rows[sub]
    return Response.json({ jsonrpc:"2.0", id, result: { structuredContent: data } })
  },
}
const handler = createChatGptMcp(config, deps)
const send = (method, params={}, t, headers={}, fn=handler) => fn(new Request(resource, {
  method:"POST", headers: {"content-type":"application/json", ...(t ? {authorization:"Bearer "+t}:{}),...headers},
  body: JSON.stringify({jsonrpc:"2.0",id:1,method,params}),
}))
const call = (name,args={},t) => send("tools/call",{name,arguments:args},t)
const result = async promise => (await (await promise).json()).result

test("feature flag is fail-closed unless canonical endpoints are configured", () => {
  assert.equal(pluginConfig({}).enabled,false)
  assert.equal(pluginConfig({ECOCUPON_CHATGPT_MCP_ENABLED:"true"}).enabled,false)
  assert.equal(validReadClaims(claims(), {...config,clientId:""}),false)
  assert.equal(pluginConfig({ECOCUPON_CHATGPT_MCP_ENABLED:"true",ECOCUPON_CHATGPT_MCP_RESOURCE:resource,
    NEXT_PUBLIC_SUPABASE_URL:"https://demo-auth.example",ECOCUPON_CHATGPT_MCP_CLIENT_ID:"demo-plugin"}).enabled,true)
})
test("disabled endpoint returns 404", async()=>assert.equal((await send("tools/list",{},null,{},createChatGptMcp({...config,enabled:false},deps))).status,404))
test("discovery uses canonical resource and issuer",()=> {
  const m=pluginResourceMetadata(config)
  assert.equal(m.resource,resource);assert.deepEqual(m.authorization_servers,[issuer]);assert.ok(m.scopes_supported.includes("offline_access"))
})
test("handshake, mixed descriptor security and no mutation tools",async()=>{
  const init=await result(send("initialize",{protocolVersion:"2025-11-25"}))
  assert.equal(init.protocolVersion,"2025-11-25")
  const {tools}=await result(send("tools/list"))
  assert.deepEqual(tools.map(t=>t.name),["list_public_coupons",...names.slice(0,3)])
  for(const t of tools) {
    assert.deepEqual(t.securitySchemes,t._meta.securitySchemes)
    assert.equal(t.securitySchemes[0].type,t.name==="list_public_coupons"?"noauth":"oauth2")
  }
})
test("public listing works without authentication and strips any incoming token",async()=>{
  assert.equal((await result(call("list_public_coupons",{},token()))).structuredContent.coupons[0].title,"Pública")
})
test("missing auth yields ChatGPT tool error and RFC9728 discovery challenge",async()=>{
  const res=await result(call("get_account"))
  assert.equal(res.isError,true)
  assert.match(res._meta["mcp/www_authenticate"][0],/oauth-protected-resource\/api\/mcp\/chatgpt/)
})
test("refuse wrong issuer, audience, client, unsigned grant, expiry before dispatch",async()=>{
  const before=dispatches
  for(const c of [{iss:"wrong"},{aud:"authenticated"},{client_id:"other"},{ecocupon_mcp_read:false},{exp:1},{role:"service_role"},{is_anonymous:true}]){
    assert.equal(validReadClaims(claims("a",c),config),false)
    assert.equal((await result(call("get_account",{},token("a",c)))).isError,true)
  }
  assert.equal(dispatches,before)
})
test("signature is verified before any private dispatch",async()=>{
  const before=dispatches
  const bad=token().split(".").slice(0,2).join(".")+".invalid"
  assert.equal((await result(call("get_account",{},bad))).isError,true)
  assert.equal(dispatches,before)
})
test("two local fixture merchants are kept separate and write tools refused",async()=>{
  for(const sub of ["a","b"]){
    assert.equal((await result(call("get_account",{},token(sub)))).structuredContent.user_id,sub)
    assert.deepEqual((await result(call("list_coupons",{},token(sub)))).structuredContent,rows[sub])
  }
  assert.equal((await result(call("get_coupon_metrics",{coupon_id:"coupon-b"},token("a")))).structuredContent,null)
  const before=dispatches
  const denied=await (await call("publish_to_instagram",{},token())).json()
  assert.equal(denied.error.code,-32602);assert.equal(dispatches,before)
})
test("reject third-party browser origins",async()=>{
  assert.equal((await send("tools/list",{},null,{origin:"https://untrusted.example"})).status,403)
})
