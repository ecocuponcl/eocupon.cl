import { expect,test } from "@playwright/test"

test("descubrimiento y separación de herramientas MCP locales",async({request,baseURL})=>{
  test.skip(!baseURL || !["localhost","127.0.0.1"].includes(new URL(baseURL).hostname) ||
    process.env.ECOCUPON_MCP_ENABLED!=="true","Requiere MCP local habilitado")
  const payload={jsonrpc:"2.0",id:1,method:"tools/list"}
  const publicList=await request.post("/api/mcp",{data:payload})
  expect((await publicList.json()).result.tools.map((t:{name:string})=>t.name)).toEqual(["list_public_coupons"])
  const privateList=await request.post("/api/mcp/coupons",{data:payload})
  expect((await privateList.json()).result.tools).toHaveLength(6)
  const denied=await request.post("/api/mcp/coupons",{data:{...payload,method:"tools/call",params:{name:"get_account"}}})
  expect(denied.status()).toBe(401)
  expect(denied.headers()["www-authenticate"]).toContain("oauth-protected-resource")
  const discovery=await request.get("/.well-known/oauth-protected-resource")
  expect((await discovery.json()).resource).toBe(baseURL+"/api/mcp/coupons")
})
