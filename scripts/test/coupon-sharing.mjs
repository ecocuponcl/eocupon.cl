import assert from "node:assert/strict"
import test from "node:test"
import { couponSharingData, openCouponFileShare, prepareCouponPng, supportsCouponFileShare } from "../../lib/coupon-sharing.ts"

const origin = "https://www.ecocupon.cl"
const coupon = {
  id: "11111111-2222-4333-8444-555555555555",
  title: "Café & medialuna",
  business_name: "Tienda de prueba",
  discount_percentage: 20,
  coupon_code: "MUESTRA",
  is_public: true,
  expires_campaign_at: null,
}
const share = couponSharingData(coupon, origin)
assert.ok(share)
const file = new File(["fake PNG"], "cupon.png", { type: "image/png" })

test("creates trusted canonical URLs and keeps the activation link inside the caption", () => {
  const url = origin + "/cupon/" + coupon.id
  assert.equal(share.url, url)
  assert.match(share.text, /Café & medialuna/)
  assert.ok(share.text.includes(url))
  assert.equal(new URL(share.whatsappUrl).searchParams.get("text"), share.text)
  const image = new URL(share.imagePath, origin)
  assert.equal(image.origin, origin)
  assert.equal(image.pathname, "/api/coupon-image")
  assert.equal(image.searchParams.get("url"), url)
  assert.equal(image.searchParams.get("layout"), "vertical")
  assert.equal(image.searchParams.has("logo"), false)
})

test("does not prepare sharing for private, expired, malformed date, or invalid ID coupons", () => {
  const now = Date.parse("2026-05-01T00:00:00Z")
  assert.equal(couponSharingData({ ...coupon, is_public: false }, origin, now), null)
  assert.equal(couponSharingData({ ...coupon, expires_campaign_at: "2026-04-30T00:00:00Z" }, origin, now), null)
  assert.equal(couponSharingData({ ...coupon, expires_campaign_at: "invalid" }, origin, now), null)
  assert.equal(couponSharingData({ ...coupon, id: "../auth/login" }, origin, now), null)
  assert.ok(couponSharingData({ ...coupon, expires_campaign_at: "2026-05-02T00:00:00Z" }, origin, now))
})

test("prepares only a successful, nonempty PNG from the same-origin route", async () => {
  const signal = new AbortController().signal
  const prepared = await prepareCouponPng(share, signal, async (path, options) => {
    assert.equal(path, share.imagePath)
    assert.deepEqual(options, { mode: "same-origin", redirect: "error", signal })
    return new Response("fake PNG", { headers: { "content-type": "image/png" } })
  })
  assert.equal(prepared.type, "image/png")
  assert.equal(prepared.name, share.fileName)
  assert.equal(await prepareCouponPng(share, signal, async () => new Response("", { status: 404 })), null)
  assert.equal(await prepareCouponPng(share, signal, async () => new Response("<html>oops</html>", { headers: { "content-type": "text/html" } })), null)
  assert.equal(await prepareCouponPng(share, signal, async () => new Response("", { headers: { "content-type": "image/png" } })), null)
  assert.equal(await prepareCouponPng({ ...share, imagePath: "https://third-party.test/image.png" }, signal, async () => assert.fail("should not fetch")), null)
})

test("hands the prepared PNG and canonical link to native share immediately", async () => {
  let payload
  const pending = openCouponFileShare({
    canShare: ({ files }) => files[0] === file,
    share: (data) => { payload = data; return Promise.resolve() },
  }, file, share)
  // Before awaiting, the native share call was already issued in the click turn.
  assert.deepEqual(payload, { files: [file], title: share.title, text: share.text })
  assert.equal(await pending, "opened")
})

test("cancel does not report success; unsupported share or rejection uses explicit fallback", async () => {
  const target = err => ({
    canShare: () => true,
    share: () => Promise.reject(new DOMException(err, err)),
  })
  assert.equal(await openCouponFileShare(target("AbortError"), file, share), "cancelled")
  assert.equal(await openCouponFileShare(target("NotAllowedError"), file, share), "unavailable")
  assert.equal(await openCouponFileShare({}, file, share), "unavailable")
  assert.equal(supportsCouponFileShare({ canShare: () => { throw Error("unavailable") }, share: () => Promise.resolve() }, file), false)
})
