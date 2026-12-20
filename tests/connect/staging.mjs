import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
const env = process.env;
const url = env.NEXT_PUBLIC_SUPABASE_URL,
  origin = env.CONNECT_BASE_URL;
assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.equal(origin, "http://localhost:3307");
const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY);
const users = [];
async function merchant() {
  const email = randomUUID() + "@example.org",
    password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.ifError(error);
  users.push(data.user.id);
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
try {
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
  await call("/api/redeem", b.cookie, claim, 403);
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
} finally {
  for (const id of users) await admin.auth.admin.deleteUser(id);
}
