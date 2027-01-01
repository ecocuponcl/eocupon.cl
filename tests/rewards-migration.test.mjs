// Prueba local con PGlite (motor PostgreSQL WASM), sin conexión a producción.
// PGLITE_MODULE=/ruta/a/node_modules/@electric-sql/pglite/dist/index.js node --test tests/rewards-migration.test.mjs
import assert from "node:assert/strict"
import { test } from "node:test"
import fs from "node:fs/promises"
let PGlite
try { ({ PGlite } = await import(process.env.PGLITE_MODULE || "@electric-sql/pglite")) } catch (error) { if (process.env.PGLITE_MODULE) throw error }
test("Migración de premios: conserva descuentos, exige reglas, limita sellos y protege la entrega", {skip: !PGlite && "Instala PGlite fuera del repo y configura PGLITE_MODULE"}, async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create schema auth;
      create role anon; create role authenticated;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
      create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
      create table public.coupons (
        id uuid primary key, user_id uuid not null, discount_percentage integer not null check(discount_percentage>0 and discount_percentage<=100),
        loyalty_goal integer check(loyalty_goal is null or loyalty_goal between 2 and 30), loyalty_prize text,
        redemption_period text, expires_campaign_at timestamptz
      );
      create table public.coupon_instances(id uuid primary key, coupon_id uuid references coupons, is_active boolean default true,
        expires_at timestamptz, loyalty_reset_at timestamptz, updated_at timestamptz);
      create table public.redemptions(id bigserial primary key, instance_id uuid references coupon_instances, redeemed_at timestamptz default now());
      insert into coupons values ('aaaaaaaa-0000-4000-8000-000000000001','11111111-0000-4000-8000-000000000001',20,null,null,'once',null);
    `)
    await db.exec(await fs.readFile(new URL("../supabase/migrations/20270101150000_rewards_standalone.sql",import.meta.url),"utf8"))
    assert.equal((await db.query("select public.rewards_standalone_ready() as ready")).rows[0].ready,true)
    await db.exec("alter table public.redemptions disable trigger rewards_stamp_cap")
    assert.equal((await db.query("select public.rewards_standalone_ready() as ready")).rows[0].ready,false)
    await db.exec("alter table public.redemptions enable trigger rewards_stamp_cap")
    const card="aaaaaaaa-0000-4000-8000-000000000002", instance="bbbbbbbb-0000-4000-8000-000000000001", owner="11111111-0000-4000-8000-000000000001"
    await assert.rejects(db.exec(`insert into coupons values ('aaaaaaaa-0000-4000-8000-000000000003','${owner}',0,null,null,'once',null)`), /check constraint/)
    await assert.rejects(db.exec(`insert into coupons values ('aaaaaaaa-0000-4000-8000-000000000003','${owner}',0,2,'Café',null,null)`), /check constraint/)
    await db.exec(`insert into coupons values ('${card}','${owner}',0,2,'Café','unlimited',null); insert into coupon_instances(id,coupon_id) values ('${instance}','${card}'); set app.uid='${owner}'`)
    const reset=async()=> (await db.query(`select reset_loyalty_card('${instance}') as ok`)).rows[0].ok
    const stamp=async()=> db.exec(`insert into redemptions(instance_id) values ('${instance}')`)
    assert.equal(await reset(),false)
    await stamp(); await stamp()
    await assert.rejects(stamp(), /reward_card_complete/)
    await db.exec("set app.uid='22222222-0000-4000-8000-000000000001'")
    assert.equal(await reset(),false)
    await db.exec(`set app.uid='${owner}'`)
    assert.equal(await reset(),true)
    assert.equal(await reset(),false)
    await stamp()
    const result=await db.query(`select count(*)::int as stamps from redemptions r join coupon_instances ci on ci.id=r.instance_id where r.instance_id='${instance}' and r.redeemed_at>ci.loyalty_reset_at`)
    assert.equal(result.rows[0].stamps,1)
    assert.equal((await db.query("select discount_percentage from coupons where loyalty_goal is null")).rows[0].discount_percentage,20)
  } finally { await db.close() }
})
