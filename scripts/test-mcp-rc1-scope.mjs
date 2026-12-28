import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { withPublicCouponLink } from "../lib/mcp/public-coupon-link.ts"

const now = Date.parse("2026-12-26T00:00:00Z")
const id = "0095c41b-8269-4737-958f-98d0322e56c5"
const base = { id, is_public: true, expires_campaign_at: null }
assert.equal(withPublicCouponLink(base, now).public_url, "https://www.ecocupon.cl/cupon/" + id)
for (const overrides of [{is_public:false},{is_public:"true"},{expires_campaign_at:"2026-12-25T00:00:00Z"},{expires_campaign_at:"invalid"},{expires_campaign_at:undefined},{id:"../secret"}]) {
  assert.equal(withPublicCouponLink({...base,...overrides}, now).public_url, null)
}
assert.equal(withPublicCouponLink({...base,expires_campaign_at:"2027-01-01T00:00:00Z"},now).public_url,"https://www.ecocupon.cl/cupon/"+id)
assert.equal(withPublicCouponLink(null, now),null)
assert.equal("public_url" in base,false)
const route = readFileSync(new URL("../app/api/mcp/coupons/route.ts", import.meta.url), "utf8")
assert.doesNotMatch(route,/publish_to_instagram/)
// El video por MCP sigue sin exponerse: bandera declarada en false y ninguna
// herramienta de video en el catálogo remoto (verificado también por
// scripts/test-mcp-remote-functional.mjs contra tools/list).
assert.match(route,/video_via_mcp: false/)
assert.match(route,/video_status: process\.env\.VIDEO_ENABLED/)
assert.doesNotMatch(route,/name:\s*"generate_video/)
assert.match(route,/integrations\.instagram\.available = false/)
const publicRoute = readFileSync(new URL("../app/api/mcp/route.ts", import.meta.url), "utf8")
assert.doesNotMatch(publicRoute,/Crear un video promocional/)
console.log("RC1 MCP scope and public link regression passed")
