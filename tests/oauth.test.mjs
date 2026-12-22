import assert from "node:assert/strict"
import test from "node:test"
import { verifiedClient } from "../lib/agent-access.ts"
import { toolPermissions, creativePermission } from "../lib/agent-permissions.ts"
import { SITE_URL } from "../lib/site-url.ts"
test("autorización posterior a verificación de identidad, aud, iss, sub, exp y cliente", () => {
  const c = {
    client_id: crypto.randomUUID(),
    sub: "A",
    iss: "issuer",
    exp: 9999999999,
    aud: SITE_URL + "/api/mcp/coupons",
  }
  const check = (patch) =>
    verifiedClient(
      "fixture." + Buffer.from(JSON.stringify({ ...c, ...patch })).toString("base64url") + ".fixture",
      "A",
      "issuer",
    )
  assert.equal(check({}), c.client_id)
  for (const p of [{ sub: "B" }, { iss: "other" }, { aud: "other" }, { client_id: null }, { exp: 1 }])
    assert.equal(check(p), null)
  assert.equal(toolPermissions.publish_to_instagram, "publish")
  assert.equal(creativePermission("pieces", "links", true), "share")
  assert.equal(creativePermission("photos", null, true), "generate")
})
