import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { parsePublicHttpsUrl } from "../security/url.mjs";

export type Provider = "jumpseller" | "instagram" | "omnisend" | "publora";
export type Hook = { event: string; key: string; id?: number };
export type Credentials = {
  token: string;
  refresh?: string;
  expires?: number;
  business?: string;
  facebookUserId?: string;   // App-Scoped User ID (ASID) — coincide con user_id en signed_request
  hooks?: Hook[];
  storeId?: string;
};
export type Account = {
  id: string;
  owner_id: string;
  provider: Provider;
  external_id: string;
  secret: string;
};
export const base =
  process.env.CONNECT_BASE_URL ||
  (process.env.NEXT_PUBLIC_SITE_URL || "https://www.ecocupon.cl").replace(/\/$/, "");
const graph = "https://graph.facebook.com/v27.0/";
const js = "https://api.jumpseller.com/v1/";
const env = process.env;
export const hash = (v: string) => createHash("sha256").update(v).digest("hex");
export function signed(
  raw: string,
  key: string,
  signature: string,
  format: "base64" | "hex" | "base64url" = "base64",
) {
  const expected = Buffer.from(
    createHmac("sha256", key).update(raw).digest(format),
  );
  return (
    !!key &&
    expected.length === Buffer.byteLength(signature) &&
    timingSafeEqual(expected, Buffer.from(signature))
  );
}
function key() {
  const value = Buffer.from(env.CONNECT_KEY || "", "base64");
  if (value.length !== 32) throw new Error("Configuración incompleta");
  return value;
}
export function seal(value: Credentials, binding: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(binding));
  const body = Buffer.concat([
    cipher.update(JSON.stringify(value)),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}
export function open(a: Account): Credentials {
  const b = Buffer.from(a.secret, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  cipher.setAAD(
    Buffer.from(a.owner_id + ":" + a.provider + ":" + a.external_id),
  );
  cipher.setAuthTag(b.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([cipher.update(b.subarray(28)), cipher.final()]).toString(),
  );
}
export class Failure extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export function ready(p: Provider) {
  if (p === "publora") return !!(env.CONNECT_KEY && env.PUBLORA_CONNECT_ENABLED === "true");
  return !!(
    env.CONNECT_KEY &&
    (p === "omnisend"
      ? env.OMNISEND_ENABLED === "true"
      : p === "jumpseller"
      ? env.JUMPSELLER_CLIENT_ID && env.JUMPSELLER_CLIENT_SECRET
      : env.META_APP_ID &&
        env.META_APP_SECRET &&
        env.META_CONFIG_ID &&
        env.META_CONNECT_ENABLED === "true")
  );
}
function params(p: Provider) {
  return {
    client_id: (p === "jumpseller"
      ? env.JUMPSELLER_CLIENT_ID
      : env.META_APP_ID)!,
    redirect_uri: base + "/api/connect/" + p + "/callback",
  };
}
export function authorize(p: Provider, state: string) {
  if (p === "omnisend" || p === "publora") throw new Failure("Este proveedor usa conexión por API key");
  const q = new URLSearchParams({ ...params(p), state, response_type: "code" });
  if (p === "jumpseller") {
    q.set("scope", "read_store read_products read_hooks write_hooks");
    return "https://accounts.jumpseller.com/oauth/authorize?" + q;
  }
  q.set("config_id", env.META_CONFIG_ID!);
  q.set("prompt", "login");
  return "https://www.facebook.com/dialog/oauth?" + q;
}
async function request(url: string, init: RequestInit) {
  const r = await fetch(url, {
    ...init,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12500),
  });
  if (!r.ok) {
    const error = await r.json().catch(() => null);
    if (
      r.status === 401 ||
      error?.error?.code === 190 ||
      error?.error === "invalid_grant"
    )
      throw new Failure("Desconecta y vuelve a autorizar la cuenta.", 401);
    throw new Failure(
      r.status === 429
        ? "Límite temporal del proveedor"
        : "El proveedor rechazó la operación. Revisa los permisos.",
      502,
    );
  }
  return r.status === 204 ? {} : r.json();
}
export function api(
  p: Provider,
  token: string,
  path: string,
  body?: Record<string, unknown>,
  method = body ? "POST" : "GET",
) {
  if (p === "omnisend" || p === "publora")
    throw new Failure("Usa la API oficial del proveedor");
  return request((p === "jumpseller" ? js : graph) + path, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
export async function exchange(
  p: Provider,
  code: string,
  refresh = false,
): Promise<Credentials> {
  if (p === "omnisend" || p === "publora") throw new Failure("Este proveedor usa conexión por API key");
  const q = new URLSearchParams({
    ...params(p),
    client_secret: (p === "jumpseller"
      ? env.JUMPSELLER_CLIENT_SECRET
      : env.META_APP_SECRET)!,
  });
  if (refresh) q.set("refresh_token", code);
  else q.set("code", code);
  if (p === "jumpseller")
    q.set("grant_type", refresh ? "refresh_token" : "authorization_code");
  const data =
    p === "jumpseller"
      ? await request("https://accounts.jumpseller.com/oauth/token", {
          method: "POST",
          body: q,
        })
      : await request(graph + "oauth/access_token?" + q, {});
  if (!data.access_token) throw new Failure("Autorización incompleta");
  return {
    token: data.access_token,
    ...(!refresh && data.store_id && { storeId: String(data.store_id) }),
    refresh: data.refresh_token || (refresh ? code : undefined),
    expires: data.expires_in
      ? Date.now() + 1000 * Number(data.expires_in)
      : undefined,
  };
}

/**
 * Renueva un token de larga duración de Meta (válido ~60 días).
 * Llama a GET /oauth/access_token?grant_type=fb_exchange_token con el token
 * existente. No requiere client_id/secret en el query cuando se usa el token
 * del usuario; Meta devuelve un token nuevo con otra ventana de 60 días.
 * https://developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived
 */
export async function refreshMetaToken(token: string): Promise<Credentials> {
  const q = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: env.META_APP_ID!,
    client_secret: env.META_APP_SECRET!,
    fb_exchange_token: token,
  });
  const data = await request(graph + "oauth/access_token?" + q, {});
  if (!data.access_token) throw new Failure("No se pudo renovar el token de Meta");
  return {
    token: data.access_token,
    expires: data.expires_in
      ? Date.now() + 1000 * Number(data.expires_in)
      : Date.now() + 60 * 24 * 3600 * 1000, // fallback: 60 días
  };
}

/**
 * Verifica y decodifica un signed_request de Meta.
 * Formato: base64url(HMAC-SHA256) + "." + base64url(JSON payload)
 * https://developers.facebook.com/docs/reference/login/signed-request/
 */
export function decodeSignedRequest(signedRequest: string, secret: string): Record<string, unknown> | null {
  const parts = signedRequest.split(".");
  if (parts.length !== 2) return null;
  const [encodedSig, encodedPayload] = parts;
  // Recalcular firma
  const expectedSig = createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
  // Comparación en tiempo constante
  try {
    const sigBuf = Buffer.from(encodedSig, "base64url");
    const expBuf = Buffer.from(expectedSig, "base64url");
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return null;
  } catch {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}
export async function identity(p: Provider, c: Credentials) {
  if (p === "omnisend" || p === "publora") throw new Failure("Este proveedor usa conexión por API key");
  if (p === "jumpseller") {
    const { store } = await api(p, c.token, "store/info.json");
    if (!store?.code) throw new Failure("Tienda sin identificar");
    c.storeId = store.id ? String(store.id) : c.storeId;
    c.hooks = [
      "product_created",
      "product_updated",
      "product_deleted",
      "product_stock_updated",
    ].map((event) => ({ event, key: randomBytes(16).toString("hex") }));
    return { external_id: String(store.code), label: store.name || store.code };
  }
  // me.id es el App-Scoped User ID (ASID) — el mismo identificador que Meta envía
  // en payload.user_id del signed_request de deauthorize/deletion callbacks.
  // client_business_id es el Business ID del Business Manager, un identificador
  // distinto que no se puede usar para resolver la identidad en los callbacks.
  const me = await api(p, c.token, "me?fields=id,client_business_id");
  c.business = me.client_business_id;
  // Guardar el ASID en las credenciales para que el callback OAuth pueda
  // persistirlo en connect_accounts.facebook_user_id.
  c.facebookUserId = me.id ? String(me.id) : undefined;
  const { data, paging } = await api(
    p,
    c.token,
    "me/assigned_instagram_accounts?fields=id,username",
  );
  if (
    !c.business ||
    data?.length !== 1 ||
    paging?.next ||
    !/^\d+$/.test(data[0]?.id)
  )
    throw new Failure("Autoriza una sola cuenta profesional");
  return { external_id: String(data[0].id), label: "@" + data[0].username };
}
type Variant = {
  id: number;
  sku?: string;
  price?: number;
  discount_price?: number;
  stock?: number;
  stock_unlimited?: boolean;
  image?: { url?: string };
};
type ProductImage = { url?: string; position?: number };
type Product = Variant & {
  name: string;
  description?: string | null;
  permalink?: string | null;
  images?: ProductImage[];
  variants?: Variant[];
};
function httpsUrl(raw?: string | null): string | null {
  const parsed = raw ? parsePublicHttpsUrl(raw) : null;
  return parsed ? parsed.toString().slice(0, 500) : null;
}
function plainDescription(raw?: string | null): string | null {
  if (!raw) return null;
  const text = raw
    .replace(/<(br|\/p|\/li|\/div)[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, 500) : null;
}
export function products(
  rows: { product: Product }[],
  account_id: string,
  batch: string,
) {
  const now = new Date().toISOString();
  return rows.flatMap(({ product: p }) => {
    if (!p?.id || !p.name) throw new Failure("Producto sin identificar");
    const sortedImages = [...(p.images || [])].sort(
      (a, b) => (a.position ?? 0) - (b.position ?? 0),
    );
    const productImage = httpsUrl(sortedImages[0]?.url);
    const description = plainDescription(p.description);
    const permalink = p.permalink ? String(p.permalink).trim().slice(0, 300) : null;
    return (p.variants?.length ? p.variants : [p]).map((v) => {
      if (!v.id) throw new Failure("Variante sin identificar");
      const discountPrice = v.discount_price ?? p.discount_price ?? null;
      return {
        account_id,
        external_id: String(p.id),
        variant: v === p ? "" : String(v.id),
        title: p.name,
        sku: v.sku ?? null,
        price: v.price ?? p.price ?? null,
        discount_price:
          typeof discountPrice === "number" && discountPrice > 0
            ? discountPrice
            : null,
        stock: v.stock_unlimited ? null : (v.stock ?? null),
        image_url: httpsUrl(v.image?.url) || productImage,
        description,
        permalink,
        updated_at: now,
        batch,
      };
    });
  });
}
