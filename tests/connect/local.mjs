// Puente local para los dos servicios HTTP efímeros de tests/database.sh.
import { createServer, request } from "node:http"
import { spawn } from "node:child_process"
import { createHmac, randomBytes } from "node:crypto"
import { mkdtempSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { once } from "node:events"
import { setTimeout as wait } from "node:timers/promises"
import assert from "node:assert/strict"

const { FIXTURE_KEY, REST_PORT, AUTH_PORT, PATH } = process.env
assert.match(FIXTURE_KEY, /^[a-f0-9]{64}$/)
for (const port of [REST_PORT, AUTH_PORT]) assert.match(port, /^\d{4,5}$/)
assert(!readdirSync(".").some(f=>/^\.env($|\.)/.test(f)), "Usar copia sin archivos de entorno")
const origin="http://localhost:3307"
const url="http://127.0.0.1:33391"
const bridge=createServer((req,res)=>{
  const auth=req.url.startsWith("/auth/v1/")
  if (!auth && !req.url.startsWith("/rest/v1/")) return res.writeHead(404).end()
  const headers={...req.headers}
  if (headers.authorization==="Bearer fixture") delete headers.authorization
  const upstream=request({host:"127.0.0.1", port:auth?AUTH_PORT:REST_PORT,
    path:req.url.slice(8),method:req.method,headers},r=>{
    res.writeHead(r.statusCode,r.headers)
    r.pipe(res)
  })
  upstream.on("error",()=>res.writeHead(502).end())
  req.pipe(upstream)
})
bridge.listen(33391,"127.0.0.1")
await once(bridge,"listening")
const dir=mkdtempSync(join(tmpdir(),"eco-pilot-"))
const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url")
const body=encode({alg:"HS256",typ:"JWT"})+"."+encode({role:"service_role",exp:Math.floor(Date.now()/1000)+1800})
const env={ PATH, PILOT_EPHEMERAL:"1", NODE_ENV:"production", NEXT_PUBLIC_SITE_URL:origin, CONNECT_BASE_URL:origin,
  NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_ANON_KEY:"fixture",
  SUPABASE_SERVICE_ROLE_KEY:body+"."+createHmac("sha256",FIXTURE_KEY).update(body).digest("base64url"),
  CONNECT_KEY:randomBytes(32).toString("base64"),CONNECT_TEST_DIR:dir,
  JUMPSELLER_CLIENT_ID:"demo",JUMPSELLER_CLIENT_SECRET:"test",META_APP_ID:"demo",META_APP_SECRET:"test",
  META_CONFIG_ID:"demo",META_CONNECT_ENABLED:"true",ECOCUPON_MCP_ENABLED:"true" }
const app=spawn(process.execPath,["-r","./tests/connect/fixtures.cjs","node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3307"],{env,stdio:"inherit"})
try {
  for(let i=0;i<90 && app.exitCode===null;i++){
    if(await fetch(origin+"/api/connect/status").then(r=>r.status===401,()=>false)) break
    await wait(500)
  }
  assert.equal(app.exitCode,null)
  const run=spawn(process.execPath,["tests/connect/staging.mjs"],{env,stdio:"inherit"})
  const [code]=await once(run,"exit")
  assert.equal(code,0)
} finally {
  app.kill()
  bridge.close()
  rmSync(dir,{recursive:true,force:true})
}
