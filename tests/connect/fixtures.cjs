// Preload only on the isolated Next server for the integration suite.
const fs = require("node:fs");
if (
  !process.env.CONNECT_TEST_DIR ||
  process.env.CONNECT_BASE_URL !== "http://localhost:3307" ||
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL)
)
  throw Error("Local staging required");
const network = global.fetch;
let n = 0;
global.fetch = async (req, init) => {
  const url = new URL(req.url || req);
  if (["127.0.0.1", "localhost"].includes(url.hostname))
    return network(req, init);
  const p = url.pathname;
  const result = Response.json.bind(Response);
  if (url.hostname === "accounts.jumpseller.com") {
    const renewed = String(init.body).includes("refresh_token");
    return result({
      access_token: renewed ? "rotated" : "original",
      refresh_token: "refresh",
      expires_in: renewed ? 3600 : 1,
    });
  }
  if (url.hostname === "api.jumpseller.com") {
    if (p.endsWith("info.json"))
      return result({
        store: { id: 123, code: "demo", name: "Tienda piloto" },
      });
    if (init.method === "DELETE") return result({});
    if (p.endsWith("hooks.json")) {
      const { hook } = JSON.parse(init.body);
      if (hook.event === "product_updated")
        fs.writeFileSync(process.env.CONNECT_TEST_DIR + "/hook", hook.token);
      return result({ hook: { id: ++n } });
    }
    if (p.endsWith("products.json")) {
      if (new Headers(init.headers).get("authorization") !== "Bearer rotated")
        return result({}, { status: 401 });
      return result([
        {
          product: {
            id: 20,
            name: "Filtro",
            description: "<p>Filtro de aceite <strong>original</strong></p>",
            permalink: "https://demo.jumpseller.com/filtro",
            images: [
              { url: "https://cdnx.jumpseller.com/demo/filtro.jpg", position: 1 },
            ],
            variants: [
              { id: 11, sku: "F1", price: 1500, discount_price: 1200, stock: 4 },
              { id: 12, sku: "F2", price: 1700, stock: 3 },
            ],
          },
        },
      ]);
    }
  }
  if (url.hostname === "graph.facebook.com") {
    if (p.endsWith("access_token"))
      return result({ access_token: "meta-test" });
    if (p.endsWith("/me")) return result({ client_business_id: "1" });
    if (p.endsWith("/assigned_instagram_accounts"))
      return result({ data: [{ id: "99", username: "piloto" }] });
    if (p.endsWith("/media")) {
      const r = await network(JSON.parse(init.body).image_url);
      if (!r.ok || r.headers.get("content-type") !== "image/jpeg")
        throw Error("Image unavailable");
      return result({ id: "333" });
    }
    if (p.endsWith("/333")) return result({ status_code: "FINISHED" });
    if (p.endsWith("/media_publish")) return result({ id: String(444 + n++) });
    if (p.endsWith("/insights"))
      return result({ data: [{ values: [{ value: 18 }] }] });
    if (p.endsWith("/99")) return result({ username: "piloto" });
  }
  throw Error("External request blocked");
};
