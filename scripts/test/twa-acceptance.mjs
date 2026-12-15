import assert from "node:assert/strict"
import { createServer } from "node:http"
import { spawn } from "node:child_process"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { setTimeout as sleep } from "node:timers/promises"

if (!process.env.PGLITE_MODULE) throw new Error("Define PGLITE_MODULE con la ruta a dist/index.js de PGlite.")
const { PGlite } = await import(pathToFileURL(resolve(process.env.PGLITE_MODULE)).href)
const db = new PGlite()
const ownerId = "10000000-1234-4567-8012-000000000001"
const coupon = {id:"10000000-1234-4567-8012-000000000101",user_id:ownerId,
  title:"Prueba TWA sin clientes",business_name:"Comercio de laboratorio",coupon_code:"TWATEST",
  is_public:true,is_active_campaign:true,expires_campaign_at:null,redemption_period:"once",
  max_total_redemptions:null,discount_percentage:20,loyalty_goal:null}
const consumerName = "Cliente ficticio validado"
const user = {id:ownerId,email:"owner-twa@example.com",aud:"authenticated",role:"authenticated",
  email_confirmed_at:"2026-01-01T00:00:00Z",app_metadata:{},user_metadata:{business_name:coupon.business_name}}
const token = [ {alg:"HS256",typ:"JWT"}, {sub:ownerId,aud:"authenticated",exp:Math.floor(Date.now()/1000)+600} ]
  .map(s=>Buffer.from(JSON.stringify(s)).toString("base64url")).join(".")+".Zml4dHVyZQ"
const cookie = "sb-127-auth-token=base64-"+Buffer.from(JSON.stringify({
  access_token:token,refresh_token:"fixture-refresh",expires_at:Math.floor(Date.now()/1000)+600,
  expires_in:600,token_type:"bearer",user,
})).toString("base64url")

const mock = createServer(async (req, res) => {
  const reply = (data,status=200) => res.writeHead(status,{"Content-Type":"application/json"}).end(JSON.stringify(data))
  const url = new URL(req.url, "http://fixture.test")
  const query = url.searchParams
  const object = req.headers.accept?.includes("vnd.pgrst.object")
  const eq = name => query.get(name)?.slice(3)
  const respond = rows => reply(object ? (rows[0] ?? null) : rows, object&&!rows.length ? 406 : 200)
  const body = async () => { let raw=""; for await (const c of req) raw+=c; return JSON.parse(raw) }
  try {
    switch(url.pathname) {
      case "/auth/v1/user": return req.headers.authorization==="Bearer "+token ? reply(user) : reply({message:"No session"},401)
      case "/rest/v1/coupons":
        if (eq("id") && eq("id")!==coupon.id || eq("user_id") && eq("user_id")!==ownerId) return respond([])
        return respond([coupon])
      case "/rest/v1/coupon_instances": {
        if(req.method==="POST") {
          const b=await body()
          assert.equal(b.coupon_id,coupon.id)
          const r=await db.query(`insert into coupon_instances(coupon_id,consumer_name,consumer_phone,expires_at)
            values($1,$2,$3,$4) returning *`,[b.coupon_id,b.consumer_name,b.consumer_phone,b.expires_at])
          return respond(r.rows)
        }
        const r=eq("id") ? await db.query("select * from coupon_instances where id=$1",[eq("id")]) :
          await db.query("select * from coupon_instances where coupon_id=$1",[eq("coupon_id")])
        return respond(r.rows.map(i=>({...i,coupons:coupon})))
      }
      case "/rest/v1/redemptions": {
        if(req.method==="POST") {
          const b=await body()
          const r=await db.query("insert into redemptions(instance_id,redeemed_by,period,notes) values($1,$2,$3,$4) returning *",
            [b.instance_id,b.redeemed_by,b.period,b.notes])
          return respond(r.rows)
        }
        const r=eq("instance_id") ?
          await db.query("select * from redemptions where instance_id=$1 and period=$2",[eq("instance_id"),eq("period")]) :
          await db.query(`select r.*, json_build_object('consumer_name',i.consumer_name,'consumer_phone',i.consumer_phone) as coupon_instances
            from redemptions r join coupon_instances i on i.id=r.instance_id where r.redeemed_by=$1`,[eq("redeemed_by")])
        return respond(r.rows)
      }
      case "/rest/v1/profiles": return respond([{id:ownerId,email:null,plan_type:"free",business_name:coupon.business_name}])
      default: return reply({message:"No fixture route"},404)
    }
  } catch(e) { return reply({message:e.message},500) }
})

let app
let logs=""
try {
  await db.exec(`
    create table coupon_instances (id uuid primary key default gen_random_uuid(), coupon_id uuid not null,
      consumer_name text, consumer_phone text, activated_at timestamptz default now(), expires_at timestamptz,
      is_active boolean default true, loyalty_reset_at timestamptz);
    create table redemptions (id uuid primary key default gen_random_uuid(), instance_id uuid references coupon_instances(id),
      redeemed_by uuid, period text, notes text, redeemed_at timestamptz default now(), unique(instance_id, period));
  `)
  await new Promise((ok,fail)=>{mock.once("error",fail);mock.listen(54329,"127.0.0.1",ok)})
  app=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-p","3141","--hostname","127.0.0.1"],{
    env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54329",NEXT_PUBLIC_SUPABASE_ANON_KEY:"fixture-anon-key",SUPABASE_SERVICE_ROLE_KEY:"fixture-admin-key"},
    stdio:["ignore","pipe","pipe"]})
  app.stdout.on("data",c=>{logs+=c});app.stderr.on("data",c=>{logs+=c})
  const base="http://127.0.0.1:3141"
  let manifest
  for(let i=0;i<50;i++) { try{manifest=await fetch(base+"/manifest.webmanifest");break}catch{await sleep(200)} }
  assert.equal(manifest?.status,200,logs)
  const manifestBody=await manifest.json()
  const start="/dashboard/mis-cupones"
  assert.equal(manifestBody.start_url,start)
  assert.equal(manifestBody.display,"standalone")
  for(const p of ["/twa/ecocupon-192.png","/twa/ecocupon-512.png"]) {
    const pic=await fetch(base+p); assert.equal(pic.status,200); assert.match(pic.headers.get("content-type"),/image\/png/)
  }
  const dal=await fetch(base+"/.well-known/assetlinks.json",{redirect:"manual"})
  assert.equal(dal.status,200)
  assert.match(dal.headers.get("content-type"),/application\/json/)
  const localDal=JSON.parse(await import("node:fs/promises").then(m=>m.readFile("public/.well-known/assetlinks.json","utf8")))
  assert.deepEqual(await dal.json(),localDal)
  assert.equal(localDal[0].target.package_name,"cl.ecocupon.twa")
  const anon=await fetch(base+start,{redirect:"manual"})
  assert.equal(anon.status,307,await anon.text())
  const login=new URL(anon.headers.get("location"),base)
  assert.equal(login.pathname,"/auth/login")
  assert.equal(login.searchParams.get("next"),start)
  const signed=await fetch(base+start,{headers:{cookie},redirect:"manual"})
  assert.equal(signed.status,200,logs)
  const activate=await fetch(base+"/api/coupon-instance",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({coupon_id:coupon.id,consumer_name:consumerName})})
  const activation=await activate.json()
  assert.equal(activate.status,200,JSON.stringify(activation))
  const precheck=await fetch(base+"/api/redeem?instance_id="+activation.id,{headers:{cookie}})
  assert.equal(precheck.status,200,JSON.stringify(await precheck.json()))
  const redeem=()=>fetch(base+"/api/redeem",{method:"POST",headers:{cookie,"Content-Type":"application/json"},
    body:JSON.stringify({instance_id:activation.id,notes:"Validación TWA de laboratorio"})})
  const first=await redeem(); assert.equal(first.status,200,JSON.stringify(await first.json()))
  const again=await redeem(); assert.equal(again.status,409,JSON.stringify(await again.json()))
  assert.equal((await db.query("select count(*)::int as n from redemptions")).rows[0].n,1)
  const history=await fetch(base+"/dashboard/"+coupon.id+"/canjes",{headers:{cookie}})
  assert.equal(history.status,200,logs)
  assert.match(await history.text(),/Cliente ficticio validado/)
  console.log("TWA: manifiesto, iconos, DAL, acceso inicial, activación y un solo canje visible en la web: OK (PostgreSQL aislado).")
} finally {
  app?.kill("SIGTERM")
  await new Promise(resolve=>mock.close(resolve))
  await db.close()
}
