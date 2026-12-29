import assert from "node:assert/strict";
import test from "node:test";
import { products, seal } from "../../lib/connect/providers.ts";
import {
  activated,
  redeemed,
  verifyAccount,
  verifyApiKey,
} from "../../lib/connect/omnisend.ts";

process.env.CONNECT_KEY = Buffer.alloc(32, 7).toString("base64");

test("products maps Jumpseller catalog fields and strips HTML safely", () => {
  const rows = products(
    [
      {
        product: {
          id: 42,
          name: "Pastillas de freno",
          description: "<p>Juego delantero<br/>cerámico &amp; silencioso</p>",
          permalink: "https://4timerepuestos.cl/pastillas",
          images: [
            { url: "https://cdnx.jumpseller.com/4time/2.jpg", position: 2 },
            { url: "https://cdnx.jumpseller.com/4time/1.jpg", position: 1 },
          ],
          variants: [
            {
              id: 101,
              sku: "PF-01",
              price: 25990,
              discount_price: 21990,
              stock: 6,
            },
          ],
        },
      },
      {
        product: {
          id: 43,
          name: "Aceite 5W30",
          images: [{ url: "http://insecure.example/a.jpg", position: 1 }],
          price: 12000,
          stock_unlimited: true,
        },
      },
    ],
    "acc-1",
    "batch-1",
  );

  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, "Pastillas de freno");
  assert.equal(rows[0].description, "Juego delantero cerámico & silencioso");
  assert.equal(rows[0].image_url, "https://cdnx.jumpseller.com/4time/1.jpg");
  assert.equal(rows[0].discount_price, 21990);
  assert.equal(rows[0].permalink, "https://4timerepuestos.cl/pastillas");
  assert.equal(rows[1].image_url, null); // http inseguro → null
  assert.equal(rows[1].stock, null);     // stock_unlimited → null
});

// Caso Motul: variante sin imagen propia; la imagen solo está en p.images.
// Reproduce el bug histórico donde image_url era null sin expand=images.
test("products usa imagen del producto cuando la variante no tiene imagen propia (caso Motul)", () => {
  const rows = products(
    [
      {
        product: {
          id: 7100,
          name: "Motul 7100 4T 10W-40",
          description: "<p>Aceite sintético para moto 4 tiempos</p>",
          permalink: "https://4timerepuestos.cl/motul-7100",
          // La imagen está en el producto, NO en las variantes
          images: [
            { url: "https://cdnx.jumpseller.com/4time/motul.jpg", position: 1 },
          ],
          variants: [
            {
              id: 7101,
              sku: "MOT-7100-1L",
              price: 29990,
              stock: 3,
              // Sin campo image → debe usar la del producto
            },
            {
              id: 7102,
              sku: "MOT-7100-4L",
              price: 89990,
              stock: 1,
              // Sin campo image → debe usar la del producto
            },
          ],
        },
      },
    ],
    "acc-motul",
    "batch-motul",
  );

  assert.equal(rows.length, 2, "Debe haber 2 variantes del Motul");

  // La imagen del producto debe propagarse a ambas variantes
  assert.equal(
    rows[0].image_url,
    "https://cdnx.jumpseller.com/4time/motul.jpg",
    "Variante 1L debe heredar imagen del producto",
  );
  assert.equal(
    rows[1].image_url,
    "https://cdnx.jumpseller.com/4time/motul.jpg",
    "Variante 4L debe heredar imagen del producto",
  );

  // Descripción y URL se propagan correctamente
  assert.equal(rows[0].description, "Aceite sintético para moto 4 tiempos");
  assert.equal(rows[0].permalink, "https://4timerepuestos.cl/motul-7100");
  assert.equal(rows[1].description, "Aceite sintético para moto 4 tiempos");
  assert.equal(rows[1].permalink, "https://4timerepuestos.cl/motul-7100");

  // SKU correcto por variante
  assert.equal(rows[0].sku, "MOT-7100-1L");
  assert.equal(rows[1].sku, "MOT-7100-4L");
});

test("Omnisend verify, activated and redeemed send expected API calls and tags", async () => {
  const calls = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      method: init?.method,
      headers: init?.headers,
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    if (String(init?.headers?.Authorization || "").includes("bad-key")) {
      return new Response("unauthorized", { status: 401 });
    }
    return new Response("{}", { status: 202 });
  };

  try {
    await verifyApiKey("valid-omnisend-key-1234");
    assert.equal(calls[0].url, "https://api.omnisend.com/api/contacts?limit=1");
    assert.equal(calls[0].method, "GET");
    assert.equal(calls[0].headers["Omnisend-Version"], "2026-03-15");

    await assert.rejects(() => verifyApiKey("bad-key-1234567890"), /inválida/);

    const account = {
      id: "acc-omn",
      owner_id: "owner-1",
      provider: "omnisend",
      external_id: "owner:abc",
      label: "Omnisend",
      secret: seal({ token: "valid-omnisend-key-1234" }, "owner-1:omnisend:owner:abc"),
    };

    await verifyAccount(account);

    calls.length = 0;
    const coupon = {
      id: "cup-1",
      title: "15% en Frenos",
      business_name: "4Time Repuestos",
      coupon_code: "FRENO15",
    };

    await activated(account, {
      instanceId: "inst-1",
      email: "cliente@ejemplo.cl",
      name: "Ana Pérez",
      consentAt: "2026-12-20T12:00:00.000Z",
      coupon,
    });

    assert.equal(calls.length, 3);
    assert.equal(calls[0].url, "https://api.omnisend.com/api/contacts");
    assert.equal(calls[1].url, "https://api.omnisend.com/api/contacts/tags");
    assert.deepEqual(calls[1].body, {
      tags: ["ecocupon", "ecocupon:activado", "cupon:FRENO15"],
      emails: ["cliente@ejemplo.cl"],
    });
    assert.equal(calls[2].url, "https://api.omnisend.com/api/events");
    assert.equal(calls[2].body.eventName, "ecocupon_coupon_activated");

    calls.length = 0;
    await redeemed(account, {
      redemptionId: "red-1",
      redeemedAt: "2026-12-20T13:00:00.000Z",
      email: "cliente@ejemplo.cl",
      coupon,
    });

    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, "https://api.omnisend.com/api/contacts/tags");
    assert.deepEqual(calls[0].body, {
      tags: ["ecocupon", "ecocupon:canjeado", "cupon:FRENO15"],
      emails: ["cliente@ejemplo.cl"],
    });
    assert.equal(calls[1].url, "https://api.omnisend.com/api/events");
    assert.equal(calls[1].body.eventName, "ecocupon_coupon_redeemed");
  } finally {
    global.fetch = originalFetch;
  }
});

import { decodeSignedRequest } from "../../lib/connect/providers.ts";
import { createHmac } from "node:crypto";

// ── decodeSignedRequest ───────────────────────────────────────────────────────

function makeSignedRequest(payload, secret) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret).update(encoded).digest("base64url");
  return sig + "." + encoded;
}

test("decodeSignedRequest: payload válido se decodifica correctamente", () => {
  const secret = "test-app-secret";
  const payload = { user_id: "123456789", algorithm: "HMAC-SHA256" };
  const sr = makeSignedRequest(payload, secret);
  const result = decodeSignedRequest(sr, secret);
  assert.ok(result !== null);
  assert.equal(result.user_id, "123456789");
});

test("decodeSignedRequest: firma incorrecta devuelve null", () => {
  const payload = { user_id: "123456789" };
  const sr = makeSignedRequest(payload, "real-secret");
  const result = decodeSignedRequest(sr, "wrong-secret");
  assert.equal(result, null);
});

test("decodeSignedRequest: formato inválido (sin punto) devuelve null", () => {
  assert.equal(decodeSignedRequest("nodothere", "secret"), null);
});

test("decodeSignedRequest: payload JSON inválido devuelve null", () => {
  const encoded = Buffer.from("{bad json").toString("base64url");
  const sig = createHmac("sha256", "s").update(encoded).digest("base64url");
  assert.equal(decodeSignedRequest(sig + "." + encoded, "s"), null);
});

// ── Renovación de token: System User Token no se renueva ─────────────────────
// service.ts::token() solo llama refreshMetaToken cuando c.expires está definido.
// Un System User Token (sin fecha de caducidad) tiene c.expires === undefined
// y no debe provocar ninguna llamada de renovación.

import { token } from "../../lib/connect/service.ts";

test("token: system user token (sin expires) no llama refreshMetaToken", async () => {
  // Construir una cuenta ficticia con credenciales sin expires.
  const ownerId = "owner-sys";
  const provider = "instagram";
  const externalId = "ig-99";
  const creds = { token: "sys-user-token" }; // sin expires
  const secret = seal(creds, ownerId + ":" + provider + ":" + externalId);
  const account = { id: "acc-sys", owner_id: ownerId, provider, external_id: externalId, label: "@test", secret };

  // Registrar si se llama a refreshMetaToken interceptando fetch.
  let refreshCalled = false;
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("fb_exchange_token")) refreshCalled = true;
    return new Response("{}", { status: 200 });
  };

  try {
    const c = await token(account);
    assert.equal(c.token, "sys-user-token");
    assert.equal(refreshCalled, false, "No debe llamar fb_exchange_token para System User Token");
  } finally {
    global.fetch = originalFetch;
  }
});

test("token: user token próximo a vencer sí llama refreshMetaToken", async () => {
  const ownerId = "owner-usr";
  const provider = "instagram";
  const externalId = "ig-100";
  // expires en 1 minuto (< 120s threshold)
  const creds = { token: "user-token", expires: Date.now() + 60000 };
  const secret = seal(creds, ownerId + ":" + provider + ":" + externalId);
  const account = { id: "acc-usr", owner_id: ownerId, provider, external_id: externalId, label: "@usr", secret };

  let refreshCalled = false;
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("fb_exchange_token")) {
      refreshCalled = true;
      return new Response(JSON.stringify({ access_token: "new-token", expires_in: 5184000 }), { status: 200 });
    }
    // Simular db().update para save()
    return new Response("{}", { status: 200 });
  };

  // Mockear db() para que save() no falle por falta de Supabase.
  // token() llama save() internamente. En el test unitario esto fallará con Failure.
  // Lo que nos importa es que fb_exchange_token fue llamado antes del intento de guardar.
  try {
    await token(account);
  } catch {
    // Puede fallar al intentar guardar (sin Supabase real), lo importante es el fetch.
  } finally {
    global.fetch = originalFetch;
  }

  assert.equal(refreshCalled, true, "Debe llamar fb_exchange_token para user token que vence");
});
