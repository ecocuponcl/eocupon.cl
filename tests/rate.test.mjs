import test from "node:test"
import assert from "node:assert/strict"
import { allowInstance, allowTrack, clientIp } from "../lib/rate-limit.ts"

test("el limitador real consume la RPC y bloquea una activación si falla", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54327"
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only"
  const req = new Request("http://localhost/", { headers: { "x-forwarded-for": "192.0.2.10, 192.0.2.11" } })
  assert.equal(clientIp(req), "192.0.2.10")
  const calls = []
  const responses = [true, true, false]
  t.mock.method(global, "fetch", async (_url, init) => {
    calls.push(JSON.parse(init.body))
    return responses.length
      ? Response.json(responses.shift())
      : Response.json({ message: "test outage" }, { status: 503 })
  })
  assert.equal((await allowTrack(req, "coupon")).allowed, true)
  assert.equal(calls.length, 2)
  assert.equal((await allowInstance(req, "POST")).reason, "rate_limited")
  assert.deepEqual(await allowInstance(req, "POST"), { allowed: false, reason: "limiter_unavailable" })
})
