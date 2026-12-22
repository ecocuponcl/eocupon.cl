import assert from "node:assert/strict"
import test from "node:test"
import { verifiedClient } from "../lib/agent-access.ts"
import { toolPermissions, creativePermission } from "../lib/agent-permissions.ts"
import { SITE_URL } from "../lib/site-url.ts"
test("autorización posterior a verificación de identidad, aud, iss, sub, exp y cliente", () => {
  const c = {
    client_id: crypto.randomUUID(),
    sub: "A",
    iss: "issuer",
    exp: 9999999999,
    aud: SITE_URL + "/api/mcp/coupons",
  }
  const check = (patch) =>
    verifiedClient(
      "fixture." + Buffer.from(JSON.stringify({ ...c, ...patch })).toString("base64url") + ".fixture",
      "A",
      "issuer",
    )
  assert.equal(check({}), c.client_id)
  for (const p of [{ sub: "B" }, { iss: "other" }, { aud: "other" }, { client_id: null }, { exp: 1 }])
    assert.equal(check(p), null)
  assert.equal(toolPermissions.publish_to_instagram, "publish")
  assert.equal(creativePermission("pieces", "links", true), "share")
  assert.equal(creativePermission("photos", null, true), "generate")
})

test("MCP privado aplica la capacidad para cada llamada y vuelve a comprobar revocación", async t=>{
  const base="http://127.0.0.1:54327"
  Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:base,NEXT_PUBLIC_SUPABASE_ANON_KEY:"fixture",
    SUPABASE_SERVICE_ROLE_KEY:"fixture",ECOCUPON_MCP_ENABLED:"true"})
  const { POST }=await import("../app/api/mcp/coupons/route.ts")
  const owner=crypto.randomUUID(), client=crypto.randomUUID()
  const token="fixture."+Buffer.from(JSON.stringify({iss:base+"/auth/v1",aud:SITE_URL+"/api/mcp/coupons",
    exp:9999999999,sub:owner,client_id:client})).toString("base64url")+".fixture"
  let allowed=true,reads=0
  const checks=[]
  t.mock.method(global,"fetch",async (url,init)=>{
    const {pathname,searchParams}=new URL(url)
    if(pathname==="/auth/v1/user") return Response.json({id:owner})
    if(pathname.endsWith("/rpc/authorize_agent_action")){
      const args=JSON.parse(init.body)
      assert.equal(args.p_owner,owner)
      assert.equal(args.p_client,client)
      checks.push(args.p_capability)
      return Response.json(allowed && args.p_capability==="read")
    }
    if(pathname.endsWith("/profiles")) return Response.json({plan_type:"business"})
    if(pathname.endsWith("/coupons")){
      assert.equal(searchParams.get("user_id"),"eq."+owner)
      reads++
      return Response.json([])
    }
    throw Error("unexpected "+pathname)
  })
  const run=async name=>(await POST(new Request("http://localhost/api/mcp/coupons",{
    method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:{}}})
  }))).json()
  assert.ok((await run("list_coupons")).result.content)
  for(const name of ["create_coupon","link_jumpseller_product","publish_to_instagram"])
    assert.equal((await run(name)).result.isError,true)
  allowed=false
  assert.equal((await run("list_coupons")).result.isError,true)
  assert.equal(reads,1)
  assert.deepEqual(checks,["read","draft","link","publish","read"])
})
