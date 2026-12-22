import test from "node:test"
import assert from "node:assert/strict"
import { listConnections, createPost, getPost } from "../../lib/publora/client.ts"
import { products } from "../../lib/connect/providers.ts"
import { checkPubloraCaps } from "../../lib/publora/limits.ts"
test("Publora usa la cuenta elegida, adjunta imagen y concilia un destino", async (t) => {
  const key = "sk_test.mock-credential-00001"
  const calls = []
  t.mock.method(global, "fetch", async (url, init) => {
    calls.push({ url, init })
    assert.equal(init.headers["x-publora-key"], key)
    if (url.endsWith("/platform-connections"))
      return Response.json({ connections: [{ platformId: "instagram-one" }] })
    if (url.endsWith("/create-post")) return Response.json({ postGroupId: "remote" })
    if (url.endsWith("/get-post/remote")) return Response.json({ posts: [{ status: "published" }] })
    throw Error("unexpected")
  })
  const [target] = await listConnections(key)
  const input = {
    content: "A",
    platforms: [target.platformId],
    mediaUrls: ["https://example.invalid/p.png"],
    scheduledTime: "2027-01-01T12:00:00Z",
  }
  const id = await createPost(input, key, "test-id")
  assert.equal(calls[1].init.headers["Idempotency-Key"], "test-id")
  assert.deepEqual(JSON.parse(calls[1].init.body), { ...input, expectedMediaType: "image" })
  assert.equal((await getPost(id, key))[0].status, "published")
  assert.equal(
    checkPubloraCaps({ scheduledNow: 3, scheduledAt: new Date(Date.now() + 60000), postsThisMonth: 2 }).ok,
    false,
  )
})
test("Jumpseller hereda SKU y stock y descarta enlaces no HTTPS", () => {
  const [row] = products(
    [
      {
        product: {
          id: 1,
          name: "Aceite",
          stock: 2,
          price: 12,
          sku: " 4T ",
          variants: [{ id: 2 }],
          permalink: "http://example.invalid",
        },
      },
    ],
    "a",
    "batch",
  )
  assert.deepEqual([row.stock, row.price, row.sku, row.permalink], [2, 12, "4T", null])
})
