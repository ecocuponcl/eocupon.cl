import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createServer } from "node:http"
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { setTimeout as sleep } from "node:timers/promises"

const dbModule = process.env.PGLITE_MODULE
if (!dbModule) throw Error("Define PGLITE_MODULE con la ruta absoluta a PGlite (instalación de prueba).")
const { PGlite } = await import(pathToFileURL(resolve(dbModule)).href)
const db = new PGlite()
const dir = await mkdtemp(join(tmpdir(), "eco-trial-test-"))
const ids = Array.from({length: 4}, (_, i) => "10000000-0000-4000-8000-00000000000" + (i+1))
const person = (id, i) => ({id, email: "eco-trial-"+i+"@example.com", aud:"authenticated", role:"authenticated",
  email_confirmed_at: i === 3 ? null : "2026-01-02T00:00:00Z", user_metadata:{}, app_metadata:{}, identities:[], created_at:"2026-01-01T00:00:00Z"})
const users = ids.map(person)
const [owner, invitee, outsider, unverified] = users
const token = i => [
  Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url"),
  Buffer.from(JSON.stringify({sub:users[i].id, exp:Math.floor(Date.now()/1000)+600, aud:"authenticated"})).toString("base64url"),
  Buffer.from("fixture-only").toString("base64url"),
].join(".")
const cookie = i => "sb-127-auth-token=base64-"+Buffer.from(JSON.stringify({access_token:token(i),
  refresh_token:"fake-refresh",expires_at:Math.floor(Date.now()/1000)+600,expires_in:600,token_type:"bearer",user:users[i]})).toString("base64url")
const rpc = async (id, action, ref=null, coupon=null, plan=null, limit=2) =>
  (await db.query("select public.ecocupon_referral_trial($1,$2,$3,$4,$5,$6) as result",[id,action,ref,coupon,plan,limit])).rows[0].result

const mock = createServer(async (req,res) => {
  const reply=(data,status=200)=>res.writeHead(status,{"Content-Type":"application/json"}).end(JSON.stringify(data))
  try {
    const pathname = new URL(req.url,"http://127.0.0.1").pathname
    if(pathname==="/auth/v1/user") {
      const u=users.find((_,i)=>req.headers.authorization==="Bearer "+token(i)) ??
        users.find(u=>{try{return JSON.parse(Buffer.from((req.headers.authorization??"").split(".")[1],"base64url")).sub===u.id;}catch{return false;}})
      return u ? reply(u) : reply({message:"No session"},401)
    }
    if(pathname==="/rest/v1/rpc/ecocupon_referral_trial" && req.headers.apikey==="trial-admin-test-only") {
      let body=""; for await (const c of req) body+=c
      const a=JSON.parse(body)
      return reply(await rpc(a.p_user,a.p_action,a.p_ref,a.p_coupon,a.p_plan,a.p_limit))
    }
    return reply({message:"Fixture route not found"},404)
  } catch(e) { return reply({message:e.message},500) }
})
let server
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create table public.profiles(id uuid primary key,plan_type text default 'free',plan_ends_at timestamptz, trial_ends_at timestamptz default now()+interval '7 days', updated_at timestamptz);
  `)
  for(const u of users) {
    await db.query("insert into auth.users values($1,$2,$3)",[u.id,u.email,u.email_confirmed_at])
    await db.query("insert into public.profiles(id) values($1)",[u.id])
  }
  const migrations=(await readdir("supabase/migrations")).filter(n=>n.endsWith("_referral_trial.sql"))
  assert.equal(migrations.length,1)
  await db.exec(await readFile(join("supabase/migrations",migrations[0]),"utf8"))
  await db.exec(await readFile("supabase/migrations/20261215191600_trial_plan_precedence.sql", "utf8"))
  const acl=(await db.query(`select has_function_privilege('anon','public.ecocupon_referral_trial(uuid,text,uuid,uuid,text,integer)','execute') as anon,
    has_function_privilege('authenticated','public.ecocupon_referral_trial(uuid,text,uuid,uuid,text,integer)','execute') as authn,
    has_function_privilege('service_role','public.ecocupon_referral_trial(uuid,text,uuid,uuid,text,integer)','execute') as svc,
    has_table_privilege('authenticated','public.ecocupon_trial_invites','select') as canread`)).rows[0]
  assert.deepEqual(acl,{anon:false,authn:false,svc:true,canread:false})

  await new Promise(resolve=>mock.listen(54321,"127.0.0.1",resolve))
  const capture=join(dir,"mail.jsonl"), hook=join(dir,"fetch.mjs"), origin="http://127.0.0.1:3137"
  await writeFile(hook,`import {appendFileSync} from "node:fs";
    const real=globalThis.fetch;
    globalThis.fetch=async (input,init)=>{
      const url=typeof input==="string" ? input : input.url;
      if(url==="https://api.resend.com/emails"){
        appendFileSync(${JSON.stringify(capture)}, init.body+"\\n");
        return new Response('{"id":"fixture-only"}',{status:200});
      }
      return real(input,init);
    };`)
  let output=""
  server=spawn(process.execPath,["--import",hook,"node_modules/next/dist/bin/next","start","-p","3137","--hostname","127.0.0.1"],{
    env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:"+mock.address().port,
      NEXT_PUBLIC_SUPABASE_ANON_KEY:"trial-anon-test-only",SUPABASE_SERVICE_ROLE_KEY:"trial-admin-test-only",
      EMAIL_PROVIDER:"resend",RESEND_API_KEY:"fake-test-only",TRIAL_REFERRAL_ENABLED:"true",TRIAL_PUBLIC_ENABLED:"true",TRIAL_CAMPAIGN_LIMIT:"2"},stdio:["ignore","pipe","pipe"]})
  server.stdout.on("data",c=>{ output+=c })
  server.stderr.on("data",c=>{ output+=c })
  let page
  for(let i=0;i<45;i++) {
    try { page=await fetch(origin+"/prueba"); break } catch { await sleep(200) }
  }
  assert.equal(page?.status,200,output)
  assert.match(await page.text(),/Prueba Ecocupon.cl por 30 días/)
  const prices=await fetch(origin+"/precios")
  const pricingHtml = await prices.text()
  assert.ok(pricingHtml.includes('href="/prueba?plan=business"'), "Falta CTA Business")
  assert.ok(pricingHtml.includes('href="/prueba?plan=pro"'), "Falta CTA Pro")
  const call=async (i, action, data={}, cross=false)=>{
    const headers={"Content-Type":"application/json",origin:cross?"https://example.com":origin}
    if(i!==null) headers.cookie=cookie(i)
    const resp=await fetch(origin+"/api/prueba",{method:"POST",headers,body:JSON.stringify({action,...data})})
    return [resp.status,await resp.json()]
  }
  assert.equal((await call(null,"status"))[0],401)
  assert.equal((await call(0,"issue",{plan:"pro"},true))[0],403)
  assert.equal((await call(3,"issue",{plan:"pro"}))[0],403)
  assert.equal((await call(0,"issue",{plan:"premium-unlimited"}))[0],400)
  // A verified address alone suffices: no referral required.
  assert.equal((await call(0,"issue",{plan:"business"}))[0],200)
  assert.equal((await call(0,"issue",{plan:"business"}))[0],429)
  assert.equal((await call(1,"issue",{plan:"pro"}))[0],200)
  assert.equal((await call(2,"issue",{plan:"pro"}))[0],409)
  assert.equal((await call(2,"status"))[1].confirmed,false)
  await db.query("update public.ecocupon_trial_invites set email_requested_at=now()-interval '5 minutes' where owner_id=$1",[owner.id])
  assert.equal((await call(0,"issue",{plan:"pro"}))[0],409)
  const mails=(await readFile(capture,"utf8")).trim().split("\n").map(x=>JSON.parse(x))
  assert.equal(mails.length,2)
  assert.deepEqual(mails[0].to,[owner.email]); assert.match(mails[0].text,/30 días.*Business/)
  assert.deepEqual(mails[1].to,[invitee.email]); assert.match(mails[1].text,/30 días.*Pro/)
  const codeOf = mail => mail.text.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/)[0]
  const code=codeOf(mails[0]), proCode=codeOf(mails[1])
  assert.equal((await call(1,"redeem",{code}))[0],400)
  await db.query("update public.profiles set plan_type='pro',plan_ends_at=now()+interval '48 hours' where id=$1",[owner.id])
  assert.equal((await call(0,"redeem",{code}))[0],409)
  await db.query("update public.profiles set plan_type='free',plan_ends_at=null where id=$1",[owner.id])
  const [redeemed,grant]=await call(0,"redeem",{code}); assert.equal(redeemed,200); assert.equal(grant.plan,"business")
  assert.equal((await call(0,"redeem",{code}))[1].activeUntil,grant.activeUntil)
  assert.equal((await call(1,"redeem",{code:proCode}))[1].plan,"pro")
  const profile=(await db.query("select plan_type,plan_ends_at,extract(epoch from plan_ends_at-updated_at) as duration, trial_ends_at <= updated_at as starter_ended from public.profiles where id=$1",[owner.id])).rows[0]
  assert.equal(profile.plan_type,"business"); assert.equal(Number(profile.duration),720*3600); assert.equal(profile.starter_ended,true)
  assert.equal((await call(0,"issue",{plan:"business"}))[0],409)
  assert.equal((await call(2,"issue",{plan:"pro"}))[0],409)
  console.log("Planes: Business y Pro por correo confirmado sin redes, cupos, cuenta, canje y 720 horas; 2 correos simulados: OK")
} finally {
  server?.kill("SIGTERM")
  await new Promise(resolve=>mock.close(resolve))
  await db.close()
  await rm(dir,{recursive:true,force:true})
}
