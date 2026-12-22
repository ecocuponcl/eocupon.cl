import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac, randomUUID, createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
const env = process.env;
const url = env.NEXT_PUBLIC_SUPABASE_URL,
  origin = env.CONNECT_BASE_URL;
assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.equal(origin, "http://localhost:3307");
const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY);
assert.equal(env.PILOT_EPHEMERAL, "1");
async function merchant() {
  const email = randomUUID() + "@example.org",
    password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.ifError(error);
  assert.ifError((await admin.from("profiles").update({ plan_type: "business" }).eq("id", data.user.id)).error);
  const cookies = {};
  const client = createServerClient(url, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => [],
      setAll: (list) => list.forEach((c) => (cookies[c.name] = c.value)),
    },
  });
  assert.ifError(
    (await client.auth.signInWithPassword({ email, password })).error,
  );
  const cookie = Object.entries(cookies)
    .map(([k, v]) => k + "=" + v)
    .join("; ");
  return { client, cookie, id: data.user.id };
}
async function call(path, cookie = "", body, status = 200, headers = {}) {
  const r = await fetch(origin + path, {
    method: body ? "POST" : "GET",
    redirect: "manual",
    headers: { cookie, origin, "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status !== status)
    throw Error(
      path +
        " " +
        r.status +
        " expected " +
        status +
        " " +
        (await r.text()).slice(0, 150),
    );
  return r;
}
async function delegated(a, b, product) {
  const oauth = url + "/auth/v1/oauth/";
  const redirect_uri = "http://127.0.0.1:3307/qa-callback";
  const resource = origin + "/api/mcp/coupons";
  const register = await fetch(oauth + "clients/register", {
    method: "POST", headers: {"content-type":"application/json"},
    body: JSON.stringify({client_name:"4Time local", redirect_uris:[redirect_uri],
      token_endpoint_auth_method:"none", grant_types:["authorization_code","refresh_token"],
      response_types:["code"]}),
  });
  assert.ok(register.ok, "Registro OAuth " + register.status);
  const {client_id} = await register.json();
  const code_verifier = randomBytes(48).toString("base64url");
  const state = randomUUID();
  const params = new URLSearchParams({client_id,redirect_uri,resource,state,
    response_type:"code",scope:"email offline_access",code_challenge_method:"S256",
    code_challenge:createHash("sha256").update(code_verifier).digest("base64url")});
  const start = await fetch(oauth+"authorize?"+params,{redirect:"manual"});
  const location = new URL(start.headers.get("location") || origin);
  const id = location.searchParams.get("authorization_id");
  assert.ok(id, "Inicio OAuth " + start.status + " " + location.searchParams.get("error"));
  const consent = "/api/oauth/consent";
  const approval = await call(consent,a.cookie,{id,permissions:["read","draft","link","publish"]});
  const target = new URL((await approval.json()).redirect);
  assert.equal(target.searchParams.get("state"),state);
  const code = target.searchParams.get("code");
  assert.ok(code);
  async function exchange(values) {
    const res = await fetch(oauth+"token",{method:"POST",body:new URLSearchParams({client_id,...values})});
    assert.equal(res.status,200,"OAuth token " + res.status);
    return res.json();
  }
  const first = await exchange({grant_type:"authorization_code",code,code_verifier,redirect_uri});
  assert.ok(first.refresh_token);
  let token = first.access_token;
  async function tool(name,args={},denied=false) {
    const response = await call("/api/mcp/coupons","",{id:1,jsonrpc:"2.0",method:"tools/call",
      params:{name,arguments:args}},200,{authorization:"Bearer "+token});
    const {result,error}=await response.json();
    assert.ok(result,error?.message || name);
    assert.equal(!!result.isError,denied,name + (result.isError ? " " + result.content[0].text : ""));
    return result.structuredContent;
  }
  // Sin registro del recurso en el emisor debe denegarse incluso con consentimiento.
  await tool("list_coupons",{},true);
  assert.ifError((await admin.from("qa_mcp_clients").insert({client_id,owner_id:a.id})).error);
  const renewed = await exchange({grant_type:"refresh_token",refresh_token:first.refresh_token});
  token = renewed.access_token;
  const claims = JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString());
  assert.equal(claims.sub,a.id);
  assert.equal(claims.client_id,client_id);
  assert.equal(claims.iss,url+"/auth/v1");
  assert.ok([claims.aud].flat().includes(resource));
  console.log("OK GoTrue OAuth, PKCE, consentimiento, rechazo sin audiencia y renovación con audiencia MCP");
  await tool("get_account");
  const input={title:"Filtro 4Time",business_name:"4Time ensayo",coupon_code:"FILTRO10",discount_percentage:10,is_public:true};
  const created=await tool("create_coupon",input);
  assert.ok(created.id);
  assert.equal((await tool("create_coupon",input)).id,created.id);
  assert.deepEqual((await b.client.from("coupons").update({title:"Ajeno"}).eq("id",created.id).select("id")).data,[]);
  const item={coupon_id:created.id};
  await tool("link_jumpseller_product",{...item,product_id:product});
  await tool("publish_to_instagram",item);
  const offer=await admin.from("connect_offers").select("product_id").eq("coupon_id",created.id).single();
  assert.equal(offer.data?.product_id,product);
  const post=await admin.from("connect_posts").select("media_id").eq("coupon_id",created.id).single();
  assert.ok(post.data?.media_id);
  assert.equal((await tool("get_coupon_metrics",item)).redemptions,0);
  const instance=await (await call("/api/coupon-instance","",{...item,consumer_name:"Cliente QA"})).json();
  await call("/api/redeem",b.cookie,{instance_id:instance.id},404);
  await call("/api/redeem",a.cookie,{instance_id:instance.id});
  await call("/api/redeem",a.cookie,{instance_id:instance.id},409);
  assert.equal((await tool("get_coupon_metrics",item)).redemptions,1);
  await call(consent,b.cookie,{action:"revoke",clientId:client_id},400);
  await tool("list_coupons");
  await call(consent,a.cookie,{action:"revoke",clientId:client_id},204);
  await tool("list_coupons",{},true);
  await tool("create_coupon",{...input,coupon_code:"DENIED"},true);
  assert.deepEqual((await a.client.from("coupons").select("id").eq("coupon_code","DENIED")).data,[]);
  assert.ifError((await a.client.auth.oauth.revokeGrant({clientId:client_id})).error);
  const retry=await fetch(oauth+"token",{method:"POST",body:new URLSearchParams({
    client_id,grant_type:"refresh_token",refresh_token:renewed.refresh_token
  })});
  assert.equal(retry.status,400);
  assert.equal((await retry.json()).error_code,"refresh_token_not_found");
  console.log("OK MCP privado, alta idempotente, enlace, Instagram simulado, métricas, aislamiento y revocación");
}
async function run() {
  const a = await merchant(),
    b = await merchant();
  const root = "/api/connect/";
  const status = async (user = a) =>
    (await call(root + "status", user.cookie)).json();
  await call(root + "status", "", null, 401);
  const { data: coupon, error } = await a.client
    .from("coupons")
    .insert({
      user_id: a.id,
      business_name: "Demo",
      coupon_code: "PILOTO",
      title: "Filtro",
      discount_percentage: 10,
      is_public: true,
    })
    .select()
    .single();
  assert.ifError(error);
  assert.ok((await b.client.from("connect_accounts").select()).error);
  assert.equal((await status(b)).coupons.length, 0);
  console.log("OK auth, RLS, owner");
  async function connect(p, expire = false) {
    const start = await call(root + p + "/start", a.cookie, {});
    const state = new URL((await start.json()).url).searchParams.get("state");
    const cookie =
      a.cookie + "; " + start.headers.get("set-cookie").split(";")[0];
    const path = root + p + "/callback?code=test&state=" + state;
    const bad = await call(path, b.cookie, null, 307);
    assert.match(bad.headers.get("location"), /error=/);
    if (expire)
      assert.ifError(
        (
          await admin
            .from("connect_states")
            .update({ expires_at: "2020-01-01" })
            .eq("owner_id", a.id)
        ).error,
      );
    const r = await call(path, cookie, null, 307);
    if (expire) return assert.match(r.headers.get("location"), /error=/);
    assert.equal(
      r.headers.get("location"),
      origin + "/integraciones#comercios",
    );
    assert.match(
      (await call(path, cookie, null, 307)).headers.get("location"),
      /error=/,
    );
    for (let i = 0; i < 30; i++) {
      const account = (await status()).accounts.find((x) => x.provider === p);
      if (account.issue) throw Error(account.issue);
      if (account.synced) return;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    throw Error("sync timeout");
  }
  await connect("jumpseller", true);
  await connect("jumpseller");
  const data = await status();
  assert.equal(data.count, 2);
  assert.ok(!JSON.stringify(data).includes("rotated"));
  assert.equal((await status(b)).count, 0);
  const payload = { product: data.products[0].id, coupon: coupon.id };
  await call(root + "jumpseller/link", b.cookie, payload, 404);
  await call(root + "jumpseller/link", a.cookie, payload);
  assert.equal((await status()).offers.length, 1);
  console.log("OK OAuth, CSRF, expiry, replay, refresh, products, link");
  const body = { id: 20 };
  const key = readFileSync(env.CONNECT_TEST_DIR + "/hook", "utf8");
  const headers = {
    "Jumpseller-Store-Code": "demo",
    "Jumpseller-Event": "product_updated",
    "Jumpseller-Hmac-Sha256": createHmac("sha256", key)
      .update(JSON.stringify(body))
      .digest("base64"),
  };
  await call(root + "jumpseller/webhook", "", body, 403);
  for (let i = 0; i < 2; i++)
    await call(root + "jumpseller/webhook", "", body, 200, headers);
  assert.equal((await admin.from("connect_events").select()).data.length, 1);
  await connect("instagram");
  await call(root + "instagram/publish", a.cookie, payload);
  await call(root + "instagram/publish", a.cookie, payload, 409);
  await call(root + "instagram/sync", a.cookie, {});
  assert.equal((await status()).posts[0].reach, 18);
  console.log("OK signed events, dedup, Instagram JPEG, publish, insights");
  const visit = randomUUID(),
    coupon_id = coupon.id;
  const event = { event: "visit", visit, coupon_id, channel: "qr" };
  for (let i = 0; i < 2; i++) await call("/api/track", "", event);
  const instance = await (
    await call("/api/coupon-instance", "", {
      coupon_id,
      visit,
      consumer_name: "Prueba",
    })
  ).json();
  const claim = { instance_id: instance.id };
  await call("/api/redeem", b.cookie, claim, 404);
  await call("/api/redeem", a.cookie, claim);
  await call("/api/redeem", a.cookie, claim, 409);
  assert.deepEqual((await status()).metrics, [
    { coupon_id, channel: "qr", visits: 1, claims: 1, redeemed: 1 },
  ]);
  assert.equal((await status(b)).metrics.length, 0);
  console.log("OK attribution, claims, redemption, double spend");
  await call("/api/qr?data=eco");
  await call("/api/flow/subscribe", "", {}, 401);
  await call("/api/flow/callback", "", {}, 400);
  await call("/api/cron/connect", "", null, 401);
  const m = await (
    await call("/api/mcp", "", {
      id: 1,
      jsonrpc: "2.0",
      method: "tools/call",
      params: { name: "list_public_coupons", arguments: {} },
    })
  ).json();
  assert.ok(m.result && !m.result.isError);
  await delegated(a,b,payload.product);
  const uninstall = { store_id: 123, app_code: "ecocupon-connect" };
  const signature = createHmac("sha256", "test")
    .update(JSON.stringify(uninstall))
    .digest("base64");
  await call(root + "jumpseller/uninstall/123", "", uninstall, 403, headers);
  await call(root + "jumpseller/uninstall/123", "", uninstall, 204, {
    ...headers,
    "Jumpseller-Event": "app_uninstalled",
    "Jumpseller-Hmac-Sha256": signature,
  });
  await call(root + "instagram/disconnect", a.cookie, {});
  assert.ok((await status()).accounts.every((x) => !x.label));
  assert.equal((await status()).count, 0);
  console.log("OK QR, Flow guard, cron guard, MCP, disconnect");
}
// El contenedor completo se descarta, incluidos los canjes y sus referencias.
await run();
