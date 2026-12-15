// PostgreSQL integration tests. Always starts a temporary instance on loopback.
// No database URL or application credentials are read.
import assert from "node:assert/strict"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { createRequire } from "node:module"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { randomUUID } from "node:crypto"
import { test } from "node:test"
import { listPublicCoupons } from "../../lib/public-coupons.ts"

const require = createRequire(join(resolve(process.env.ECO_TEST_DEPS_DIR ?? "."), "package.json"))
const { default: EmbeddedPostgres } = require("embedded-postgres")

async function localPort() {
  const socket = createServer()
  await new Promise((ok, no) => socket.listen(0, "127.0.0.1", ok).once("error", no))
  const {port} = socket.address()
  await new Promise((ok, no) => socket.close(error => error ? no(error) : ok()))
  return port
}

const owner = "10000000-0000-4000-8000-000000000001"
const outsider = "10000000-0000-4000-8000-000000000002"
const campaign = "20000000-0000-4000-8000-000000000001"
const first = "30000000-0000-4000-8000-000000000001"
const second = "30000000-0000-4000-8000-000000000002"
const third = "30000000-0000-4000-8000-000000000003"
const fourth = "30000000-0000-4000-8000-000000000004"
const farEnd = "2099-01-01T00:00:00.000Z"
const lesserEnd = "2098-01-01T00:00:00.000Z"

test("catálogo web/MCP comparte filtros, vigencia estricta y orden estable",async () => {
  const observed=[]
  const q = {
    select(...args) { observed.push(["select",...args]); return this },
    eq(...args) { observed.push(["eq",...args]); return this },
    or(...args) { observed.push(["or",...args]); return this },
    order(...args) { observed.push(["order",...args]); return this },
    limit(n) { observed.push(["limit",n]); return this },
  }
  const db = { from(table) { observed.push(["from",table]); return q } }
  for (const max of [12,50]) {
    observed.length=0
    assert.equal(listPublicCoupons(db,max,new Date("2026-12-15T15:00:00.000Z")),q)
    assert.deepEqual(observed.filter(([op])=>op!=="select"),[
      ["from","coupons"],["eq","is_public",true],
      ["or","expires_campaign_at.is.null,expires_campaign_at.gt.2026-12-15T15:00:00.000Z"],
      ["order","created_at",{ascending:false}],["order","id",{ascending:false}],["limit",max],
    ])
  }
})

test("regresiones transaccionales sobre PostgreSQL local", async t => {
  const dir = await mkdtemp(join(tmpdir(),"eco-regression-"))
  const pg = new EmbeddedPostgres({
    databaseDir:join(dir,"db"), port:await localPort(), password:randomUUID(), autoRehydrateSymlinks:true,
    postgresFlags:["-h","127.0.0.1","-c","unix_socket_directories="], onLog:message=>{ if (process.env.ECO_TEST_DEBUG) console.error(message) },
  })
  const clients=[]
  let started=false
  const connect = async () => {
    const client=pg.getPgClient()
    clients.push(client)
    await client.connect()
    return client
  }
  try {
    await pg.initialise()
    await pg.start()
    started=true
    const root=await connect()
    await root.query(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
      create table public.profiles (id uuid primary key references auth.users, plan_type text,
        trial_ends_at timestamptz);
      create table public.coupons (id uuid primary key, user_id uuid not null references auth.users,
        title text, business_name text, created_at timestamptz default now(), loyalty_goal int, loyalty_prize text);
      create function public.set_updated_at() returns trigger language plpgsql as $$
        begin new.updated_at=now(); return new; end $$;`)
    for (const name of ["0013_coupon_instances_and_redemptions","0016_flow_subscriptions"]) {
      await root.query(await readFile(new URL("../../supabase/migrations/"+name+".sql",import.meta.url),"utf8"))
    }
    await root.query("alter table public.coupon_instances add column loyalty_reset_at timestamptz")
    await root.query("grant select, insert, update on all tables in schema public to service_role; grant insert on public.redemptions to authenticated")
    for (const name of ["0027_atomic_redemptions","0028_atomic_flow_payments"]) {
      await root.query(await readFile(new URL("../../supabase/migrations/"+name+".sql",import.meta.url),"utf8"))
    }
    await root.query('insert into auth.users values ($1),($2)',[owner,outsider])
    await root.query("insert into public.profiles (id,flow_subscription_id,plan_type) values ($1,'sus_test','free'),($2,'sus_other','pro')",[owner,outsider])
    await root.query("insert into public.coupons (id,user_id,title,business_name,max_total_redemptions,redemption_period) values ($1,$2,'Cupón','Comercio',1,'unlimited')",[campaign,owner])
    for (const id of [first,second,third,fourth]) {
      await root.query("insert into public.coupon_instances (id,coupon_id,consumer_name) values ($1,$2,'Prueba')",[id,campaign])
    }
    const x=await connect(), y=await connect()
    for (const c of [x,y]) await c.query("set role service_role; set statement_timeout = '10s'")
    const redeem=async (c,id,confirm=true,actor=owner)=>
      (await c.query("select public.merchant_redeem_coupon($1,$2,$3,$4) as r",[id,actor,confirm," comentario "])).rows[0].r
    const pay=async (c,order,until=farEnd,actor=owner,subscription="sus_test",amount=9990)=>
      (await c.query("select public.apply_flow_plan_payment($1,$2,$3,$4,$5,$6,$7) as r",
        [order,actor,subscription,"order_"+order,amount,until,{subscriptionId:subscription}])).rows[0].r
    const rows=async (sql,params)=> (await root.query(sql,params)).rows
    const count=async (table)=>Number((await rows("select count(*) as n from public."+table))[0].n)

    await t.test("permisos: no hay RPC ni inserción directa desde el rol autenticado",async () => {
      assert.deepEqual((await rows(`select
        has_function_privilege('authenticated','public.merchant_redeem_coupon(uuid,uuid,boolean,text)','execute') as redeem,
        has_function_privilege('anon','public.apply_flow_plan_payment(bigint,uuid,text,text,integer,timestamptz,jsonb)','execute') as pay,
        has_table_privilege('authenticated','public.redemptions','insert') as direct`))[0],
      {redeem:false,pay:false,direct:false})
      assert.equal((await redeem(x,first,false,outsider)).reason,"forbidden")
      assert.equal(await count("redemptions"),0)
    })

    await t.test("el precheck no escribe; dos instancias simultáneas disputan un solo canje",async () => {
      assert.equal((await redeem(x,first,false)).ok,true)
      assert.equal(await count("redemptions"),0)
      await x.query("begin")
      const accepted=await redeem(x,first)
      assert.equal(accepted.campaign_total,1)
      const waiting=redeem(y,second)
      try {
        const outcome=await Promise.race([waiting.then(()=>"returned"),new Promise(r=>setTimeout(()=>r("blocked"),150))])
        assert.equal(outcome,"blocked")
      } finally {
        await x.query("commit")
      }
      assert.equal((await waiting).reason,"max_reached")
      assert.equal((await redeem(y,second,false)).reason,"max_reached")
      assert.equal(await count("redemptions"),1)
    })

    await t.test("una semana local reconoce canjes legacy y permite el siguiente período",async () => {
      await root.query("update public.coupons set max_total_redemptions=null, redemption_period='weekly' where id=$1",[campaign])
      await root.query(`insert into public.redemptions (instance_id,redeemed_by,period,redeemed_at) values
        ($1,$3,'legacy-wrong-week',now()),
        ($2,$3,'legacy-previous-week',(date_trunc('week',now() at time zone 'America/Santiago') - interval '1 minute') at time zone 'America/Santiago')`,[third,fourth,owner])
      assert.equal((await redeem(x,third,false)).reason,"already_redeemed")
      assert.equal((await redeem(x,fourth,false)).ok,true)
      assert.equal((await redeem(x,fourth)).ok,true)
      const [{period}]=await rows("select period from public.redemptions where instance_id=$1 and period like 'v2:%'",[fourth])
      assert.match(period,/^v2:weekly:\d{4}-W\d{2}$/)
      assert.equal((await redeem(x,fourth)).reason,"already_redeemed")
      await root.query("update public.coupons set expires_campaign_at=now() where id=$1",[campaign])
      assert.equal((await redeem(x,second,false)).reason,"campaign_expired")
      assert.equal((await redeem(x,second)).reason,"campaign_expired")
    })

    await t.test("un fallo al activar revierte el asiento; los reintentos son idempotentes",async () => {
      await root.query(`create function public.force_test_failure() returns trigger language plpgsql as $$
        begin raise exception 'fallo de prueba'; end $$;
        create trigger force_test_failure before update on public.profiles
          for each row execute function public.force_test_failure();`)
      await assert.rejects(pay(x,1),/fallo de prueba/)
      assert.equal(await count("flow_payments"),0)
      await root.query("drop trigger force_test_failure on public.profiles")
      const statuses=await Promise.all([pay(x,1),pay(y,1)])
      assert.deepEqual(statuses.sort(),["applied","duplicate"])
      assert.equal(await count("flow_payments"),1)
      const [p]=await rows("select plan_type,plan_ends_at from public.profiles where id=$1",[owner])
      assert.equal(p.plan_type,"pro")
      assert.equal(p.plan_ends_at.toISOString(),farEnd)
    })

    await t.test("historial pendiente, orden fuera de secuencia y cambio de titular",async () => {
      assert.equal(await pay(x,2,null),"pending_period")
      assert.equal((await rows("select applied_at from public.flow_payments where flow_order=2"))[0].applied_at,null)
      assert.equal(await pay(x,2,lesserEnd),"applied")
      assert.equal((await rows("select plan_ends_at from public.profiles where id=$1",[owner]))[0].plan_ends_at.toISOString(),farEnd)
      assert.equal(await pay(x,2,farEnd,outsider,"sus_other"),"order_conflict")
      assert.equal(await pay(x,3,farEnd,owner,"sus_old"),"subscription_changed")
      assert.equal(await pay(x,4,farEnd,owner,"sus_test",0),"invalid_payment")
      assert.equal(await count("flow_payments"),2)
      await root.query("update public.profiles set plan_type='business', plan_ends_at=null where id=$1",[owner])
      assert.equal(await pay(x,5),"applied")
      const [business]=await rows("select plan_type,plan_ends_at from public.profiles where id=$1",[owner])
      assert.deepEqual(business,{plan_type:"business",plan_ends_at:null})
    })
  } finally {
    await Promise.allSettled(clients.map(c=>c.end()))
    if (started) await pg.stop()
    await rm(dir,{recursive:true,force:true})
  }
})
