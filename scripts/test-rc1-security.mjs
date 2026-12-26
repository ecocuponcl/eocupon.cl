import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import {
  buildVerifiedClientErrorUrl,
  filterSupabaseAuthCookies,
  isSafeOAuthRedirectUri,
  validateSupabaseJwtClaims,
} from "../lib/oauth/security.ts"
import {
  assertPublicHttpsUrl,
  isAllowedSupabaseLogoUrl,
  parsePublicHttpsUrl,
} from "../lib/security/url.mjs"
import { products } from "../lib/connect/providers.ts"

const SITE_URL = "https://www.ecocupon.cl"
const SUPABASE_URL = "https://vwjdfyljacoxwabtfoco.supabase.co"
const ISSUER = `${SUPABASE_URL}/auth/v1`

function makeJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url")
  return `${header}.${body}.fakesig`
}

test("OAuth redirect validation blocks XSS, unverified HTTP and private IPs", () => {
  for (const bad of [
    "",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "http://evil.example.com/callback",
    "https://user:pass@app.example.com/callback",
    "https://app.example.com/callback#fragment",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.1/callback",
    "https://192.168.1.50/callback",
    "https://172.16.0.10/callback",
    "https://metadata.google.internal/cb",
  ]) {
    assert.equal(isSafeOAuthRedirectUri(bad), null, `should reject ${bad}`)
  }

  assert.ok(isSafeOAuthRedirectUri("https://chatgpt.com/connector_platform_oauth_redirect"))
  assert.ok(isSafeOAuthRedirectUri("http://127.0.0.1:8787/callback"))
  assert.ok(isSafeOAuthRedirectUri("http://localhost:3000/callback"))

  const fallback = buildVerifiedClientErrorUrl({
    siteUrl: SITE_URL,
    fallbackPath: "/oauth/consent",
    verifiedRedirectUri: null,
    errorCode: "access_denied",
    state: "evil",
  })
  assert.equal(fallback, "https://www.ecocupon.cl/oauth/consent?error=access_denied")

  const unsafeFallback = buildVerifiedClientErrorUrl({
    siteUrl: SITE_URL,
    fallbackPath: "/oauth/authorize",
    verifiedRedirectUri: "javascript:alert(document.cookie)",
    errorCode: "access_denied",
  })
  assert.equal(unsafeFallback, "https://www.ecocupon.cl/oauth/authorize?error=access_denied")
})

test("OAuth cookie filtering forwards only Supabase sb-* cookies", () => {
  const filtered = filterSupabaseAuthCookies(
    "eco_jumpseller=secret123; sb-vwjdfyljacoxwabtfoco-auth-token=abc; tracking=xyz; sb-refresh=def",
  )
  assert.equal(filtered, "sb-vwjdfyljacoxwabtfoco-auth-token=abc; sb-refresh=def")
  assert.equal(filterSupabaseAuthCookies("eco_instagram=tok; evil=1"), "")
})

test("JWT claim validation rejects forged issuers, expired tokens, wrong roles and incomplete OAuth claims", () => {
  const now = 1_800_000_000
  const uid = "11111111-2222-4333-8444-555555555555"
  const cid = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
  const sid = "99999999-8888-4777-8666-555555555555"

  assert.equal(validateSupabaseJwtClaims("not-a-jwt", ISSUER, now).ok, false)
  assert.equal(
    validateSupabaseJwtClaims(makeJwt({ iss: "https://evil.test/auth/v1", exp: now + 60, sub: uid }), ISSUER, now).ok,
    false,
  )
  assert.equal(
    validateSupabaseJwtClaims(makeJwt({ iss: ISSUER, exp: now - 1, sub: uid }), ISSUER, now).ok,
    false,
  )
  assert.equal(
    validateSupabaseJwtClaims(makeJwt({ iss: ISSUER, exp: now + 60, sub: "not-a-uuid" }), ISSUER, now).ok,
    false,
  )
  assert.equal(
    validateSupabaseJwtClaims(makeJwt({ iss: ISSUER, exp: now + 60, sub: uid, role: "service_role" }), ISSUER, now).ok,
    false,
  )
  assert.equal(
    validateSupabaseJwtClaims(makeJwt({ iss: ISSUER, exp: now + 60, sub: uid, client_id: cid }), ISSUER, now).ok,
    false,
  )
  assert.equal(
    validateSupabaseJwtClaims(
      makeJwt({ iss: ISSUER, exp: now + 60, sub: uid, client_id: cid, session_id: sid, scope: "  " }),
      ISSUER,
      now,
    ).ok,
    false,
  )

  const okUser = validateSupabaseJwtClaims(
    makeJwt({ iss: ISSUER, exp: now + 60, sub: uid, role: "authenticated" }),
    ISSUER,
    now,
  )
  assert.equal(okUser.ok, true)
  assert.equal(okUser.isOAuthClient, false)

  const okOAuth = validateSupabaseJwtClaims(
    makeJwt({ iss: ISSUER, exp: now + 60, sub: uid, role: "authenticated", client_id: cid, session_id: sid, scope: "openid email" }),
    ISSUER,
    now,
  )
  assert.equal(okOAuth.ok, true)
  assert.equal(okOAuth.isOAuthClient, true)
})

test("SSRF URL guard blocks private IPs, metadata endpoints, DNS rebinding and non-logo Supabase paths", async () => {
  for (const bad of [
    "http://cdn.example.com/a.png",
    "https://127.0.0.1/a.png",
    "https://169.254.169.254/latest/meta-data/",
    "https://[::1]/a.png",
    "https://[::ffff:127.0.0.1]/a.png",
    "https://localhost/a.png",
    "https://internal.local/a.png",
    "https://user:pass@cdn.example.com/a.png",
  ]) {
    assert.equal(parsePublicHttpsUrl(bad), null, `should reject ${bad}`)
  }

  await assert.rejects(
    assertPublicHttpsUrl("https://rebind.example.com/img.png", {
      lookup: async () => [{ address: "169.254.169.254", family: 4 }],
    }),
  )
  await assert.rejects(
    assertPublicHttpsUrl("https://rebind-v6.example.com/img.png", {
      lookup: async () => [{ address: "fe80::1", family: 6 }],
    }),
  )
  await assert.rejects(
    assertPublicHttpsUrl("https://empty-dns.example.com/img.png", {
      lookup: async () => [],
    }),
  )

  const safe = await assertPublicHttpsUrl("https://cdn.example.com/img.png", {
    lookup: async () => [{ address: "93.184.216.34", family: 4 }],
  })
  assert.equal(safe.hostname, "cdn.example.com")

  assert.equal(
    isAllowedSupabaseLogoUrl(`${SUPABASE_URL}/storage/v1/object/public/logos/user/a.png`, SUPABASE_URL),
    true,
  )
  assert.equal(
    isAllowedSupabaseLogoUrl(`${SUPABASE_URL}/storage/v1/object/public/creative-private/user/a.png`, SUPABASE_URL),
    false,
  )
  assert.equal(
    isAllowedSupabaseLogoUrl("https://evil.example.com/storage/v1/object/public/logos/a.png", SUPABASE_URL),
    false,
  )
})

test("Jumpseller catalog sync drops unsafe or private image URLs", () => {
  const mapped = products(
    [
      {
        product: {
          id: 1,
          name: "Filtro",
          images: [{ url: "https://169.254.169.254/latest/meta-data", position: 1 }],
          variants: [{ id: 10, price: 9990, stock: 2 }],
        },
      },
      {
        product: {
          id: 2,
          name: "Bujía",
          images: [{ url: "https://cdnx.jumpseller.com/4time/bujia.jpg", position: 1 }],
          variants: [{ id: 20, price: 4990, stock: 5 }],
        },
      },
    ],
    "acc-1",
    "batch-1",
  )
  assert.equal(mapped[0].image_url, null)
  assert.equal(mapped[1].image_url, "https://cdnx.jumpseller.com/4time/bujia.jpg")
})

test("ai-background separates internal key from OpenAI key, sanitizes errors and keeps gpt-image-2", async () => {
  const { POST } = await import("../app/api/creative/ai-background/route.ts")
  const origEnv = {
    CREATIVE_PROVIDER_KEY: process.env.CREATIVE_PROVIDER_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  }
  const origFetch = global.fetch

  try {
    process.env.CREATIVE_PROVIDER_KEY = "shared-secret-not-allowed"
    process.env.OPENAI_API_KEY = "shared-secret-not-allowed"
    const sameRes = await POST(
      new Request("https://www.ecocupon.cl/api/creative/ai-background", {
        method: "POST",
        headers: { Authorization: "Bearer shared-secret-not-allowed" },
        body: JSON.stringify({ prompt: "test" }),
      }),
    )
    assert.equal(sameRes.status, 503)

    process.env.CREATIVE_PROVIDER_KEY = "internal-creative-token-123"
    process.env.OPENAI_API_KEY = "sk-openai-separate-key-456"

    const noAuth = await POST(
      new Request("https://www.ecocupon.cl/api/creative/ai-background", { method: "POST" }),
    )
    assert.equal(noAuth.status, 401)

    const badAuth = await POST(
      new Request("https://www.ecocupon.cl/api/creative/ai-background", {
        method: "POST",
        headers: { Authorization: "Bearer wrong-token" },
      }),
    )
    assert.equal(badAuth.status, 403)

    let capturedModel = null
    global.fetch = async (url, init) => {
      if (String(url).includes("openai.com")) {
        capturedModel = JSON.parse(String(init.body)).model
        return new Response("secret-upstream-stack-trace", { status: 500 })
      }
      throw new Error("unexpected fetch")
    }

    const upstreamFail = await POST(
      new Request("https://www.ecocupon.cl/api/creative/ai-background", {
        method: "POST",
        headers: {
          Authorization: "Bearer internal-creative-token-123",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prompt: "emerald studio" }),
      }),
    )
    assert.equal(upstreamFail.status, 502)
    assert.equal(capturedModel, "gpt-image-2")
    const errText = await upstreamFail.text()
    assert.equal(errText.includes("secret-upstream-stack-trace"), false)
    assert.equal(errText.includes("detail"), false)

    global.fetch = async (url) => {
      if (String(url).includes("openai.com")) {
        return Response.json({ data: [{ url: "https://169.254.169.254/latest/meta-data" }] })
      }
      assert.fail("must not fetch private image URL")
    }
    const ssrfRes = await POST(
      new Request("https://www.ecocupon.cl/api/creative/ai-background", {
        method: "POST",
        headers: {
          Authorization: "Bearer internal-creative-token-123",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prompt: "emerald studio" }),
      }),
    )
    assert.equal(ssrfRes.status, 502)
  } finally {
    global.fetch = origFetch
    if (origEnv.CREATIVE_PROVIDER_KEY === undefined) delete process.env.CREATIVE_PROVIDER_KEY
    else process.env.CREATIVE_PROVIDER_KEY = origEnv.CREATIVE_PROVIDER_KEY
    if (origEnv.OPENAI_API_KEY === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = origEnv.OPENAI_API_KEY
  }
})

test("Creative Bearer compatibility preserves CSRF for cookie POSTs and backups stay ignored", () => {
  const gitignore = readFileSync(new URL("../.gitignore", import.meta.url), "utf8")
  assert.match(gitignore, /^backups\/$/m)

  const creativeService = readFileSync(new URL("../lib/creative/service.ts", import.meta.url), "utf8")
  assert.match(creativeService, /if\s*\(post\s*&&\s*!bearer\s*&&\s*originHeader\s*!==\s*reqOrigin/)
  assert.match(creativeService, /if\s*\(post\s*&&\s*bearer\s*&&\s*originHeader\s*!==\s*null/)

  const oauthAuthorizePage = readFileSync(
    new URL("../app/oauth/authorize/page.tsx", import.meta.url),
    "utf8",
  )
  assert.match(oauthAuthorizePage, /buildVerifiedClientErrorUrl/)
  assert.doesNotMatch(oauthAuthorizePage, /\$\{redirectUri\}/)
})
