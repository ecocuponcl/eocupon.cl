import test from "node:test";
import assert from "node:assert/strict";
import { verifyPublora } from "../lib/publora/connection.ts";
const key = "sk_demo_fixture." + "a".repeat(48);
const json = (body, status = 200) => new Response(JSON.stringify(body), {status});

test("Publora read-only verification uses official HTTPS URL and confined credential", async () => {
  const result = await verifyPublora(key, async (url, init) => {
    assert.equal(url, "https://api.publora.com/api/v1/platform-connections");
    assert.equal(init.headers["x-publora-key"], key);
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    return json({success: true, connections: [{platformId: "instagram-demo"}, {platformId: "instagram-expired", connectionStatus: "reconnect_required"}]});
  });
  assert.deepEqual(result, {count: 1});
});
test("Invalid key rejected before outgoing request", async () => {
  await assert.rejects(verifyPublora("wrong", async () => { assert.fail("unexpected call"); }), {status: 400});
});
test("Provider auth and malformed response never leak submitted secret", async () => {
  await assert.rejects(verifyPublora(key, async () => json({secret: key}, 401)), error => error.status === 401 && !error.message.includes(key));
  await assert.rejects(verifyPublora(key, async () => json({success: true, connections: "bad"})), {status: 502});
});
test("No connected accounts is not a successful connection", async () => {
  await assert.rejects(verifyPublora(key, async () => json({success: true, connections: []})), {status: 409});
});
test("Network and redirects fail safely without returning provider details", async () => {
  await assert.rejects(verifyPublora(key, async () => { throw Error(key); }), error => error.status === 502 && !error.message.includes(key));
});
