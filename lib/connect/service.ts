import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyAccount } from "./omnisend";
import { PubloraConnectionError, verifyPublora } from "@/lib/publora/connection";
import {
  Account,
  api,
  base,
  Credentials,
  exchange,
  Failure,
  open,
  products,
  ready,
  refreshMetaToken,
  seal,
} from "./providers";

export async function verifyPubloraConnection(apiKey: string) {
  try { return await verifyPublora(apiKey); }
  catch (error) {
    if (error instanceof PubloraConnectionError) throw new Failure(error.message, error.status);
    throw error;
  }
}

export function db() {
  const client = createAdminClient();
  if (!client) throw new Failure("Servicio no configurado", 503);
  return client;
}
export function checked<T>(r: { data: T; error: { code?: string } | null }) {
  if (r.error)
    throw r.error.code === "23505"
      ? new Failure("Ya existe una vinculación o publicación", 409)
      : new Failure(
          "No se pudo completar la operación en la base de datos",
          503,
        );
  return r.data!;
}
export function message(e: unknown) {
  return e instanceof Failure
    ? e.message
    : "Error temporal de conexión. Intenta nuevamente.";
}
async function save(a: Account, c: Credentials) {
  const secret = seal(c, a.owner_id + ":" + a.provider + ":" + a.external_id);
  checked(
    await db()
      .from("connect_accounts")
      .update({ secret })
      .eq("id", a.id)
      .select("id")
      .single(),
  );
}
export async function token(a: Account) {
  if (!a.secret)
    throw new Failure("Desconecta y vuelve a autorizar la cuenta.", 401);
  const c = open(a);
  // Solo renovar si el token tiene fecha de expiración explícita (tokens de usuario).
  // Los tokens de usuario del sistema (System User Token, sin fecha de expiración)
  // tienen c.expires === undefined — no deben pasar por fb_exchange_token porque
  // Meta rechaza ese grant para tokens de sistema.
  if (c.expires && c.expires < Date.now() + 120000) {
    if (a.provider === "jumpseller") {
      if (!c.refresh)
        throw new Failure("Desconecta y vuelve a autorizar la cuenta.", 401);
      Object.assign(c, await exchange(a.provider, c.refresh, true));
    } else if (a.provider === "instagram") {
      // Meta long-lived user tokens renew via fb_exchange_token (no refresh_token needed).
      // System user tokens (no expiry) no llegan aquí porque c.expires === undefined.
      Object.assign(c, await refreshMetaToken(c.token));
    } else {
      throw new Failure("Desconecta y vuelve a autorizar la cuenta.", 401);
    }
    await save(a, c);
  }
  return c;
}
async function catalog(a: Account, c: Credentials) {
  for (const h of c.hooks || []) {
    if (h.id) continue;
    const { hook } = await api(a.provider, c.token, "hooks.json", {
      hook: {
        name: "Ecocupon " + h.event,
        url: base + "/api/connect/jumpseller/webhook",
        event: h.event,
        token: h.key,
      },
    });
    if (!hook?.id) throw new Failure("No se pudo registrar la sincronización");
    h.id = hook.id;
    await save(a, c);
  }
  const batch = randomUUID();
  for (let page = 1; page <= 1000; page++) {
    const rows = await api(
      a.provider,
      c.token,
      // expand=images devuelve el array de imágenes del producto. Sin él, p.images
      // llega vacío y la variante debe tener su propia imagen (variant.image) para
      // que image_url no sea null. Agregar expand evita el image_url null en
      // productos como el Motul 7100 (sin imagen de variante, imagen solo en p.images).
      "products.json?limit=100&page=" + page + "&expand=images",
    );
    if (!Array.isArray(rows))
      throw new Failure("Respuesta de catálogo inválida");
    const values = products(rows, a.id, batch);
    if (values.length)
      checked(
        await db()
          .from("connect_products")
          .upsert(values, { onConflict: "account_id,external_id,variant" }),
      );
    // Remove absent items only after a complete scan. Partial retries preserve links.
    if (rows.length < 100) {
      checked(
        await db()
          .from("connect_products")
          .delete()
          .eq("account_id", a.id)
          .neq("batch", batch),
      );
      return;
    }
  }
  throw new Failure("El catálogo requiere sincronización por lotes");
}
async function insights(a: Account, c: Credentials) {
  const id = a.external_id;
  const account = await api("instagram", c.token, id + "?fields=username");
  if (account.username)
    checked(
      await db()
        .from("connect_accounts")
        .update({ label: "@" + account.username })
        .eq("id", a.id),
    );
  const posts = checked(
    await db()
      .from("connect_posts")
      .select("id,media_id")
      .eq("account_id", a.id)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(20),
  );
  for (const post of posts) {
    const result = await api(
      "instagram",
      c.token,
      post.media_id + "/insights?metric=reach",
    );
    const reach = result.data?.[0]?.values?.[0]?.value;
    if (typeof reach === "number")
      checked(
        await db().from("connect_posts").update({ reach }).eq("id", post.id),
      );
  }
}
export async function sync(a: Account) {
  const start = new Date().toISOString();
  const lease = new Date(Date.now() + 180000).toISOString();
  const current = checked(
    await db()
      .from("connect_accounts")
      .update({ lease_until: lease })
      .eq("id", a.id)
      .lt("lease_until", start)
      .select()
      .maybeSingle(),
  );
  if (!current) throw new Failure("Sincronización en curso", 409);
  let issue = null;
  let revoked = false;
  try {
    if (a.provider === "omnisend") {
      if (!ready("omnisend")) throw new Failure("Omnisend pausado", 503);
      await verifyAccount(current);
    } else if (a.provider === "publora") {
      if (!ready("publora")) throw new Failure("Conexión Publora deshabilitada", 503);
      await verifyPubloraConnection(open(current).token);
    } else {
      const c = await token(current);
      if (a.provider === "jumpseller") {
        await catalog(a, c);
        // Intentar otorgar prueba Ecommerce de 30 días al primer sync exitoso.
        // Fire-and-forget: si falla no interrumpe el sync ni lanza al usuario un error.
        grantJumpsellerEcommerceTrial(a.owner_id).catch(() => {});
      } else {
        await insights(a, c);
      }
    }
    checked(
      await db()
        .from("connect_events")
        .update({ pending: false })
        .eq("account_id", a.id)
        .lt("created_at", start),
    );
  } catch (e) {
    issue = message(e);
    revoked =
      e instanceof Failure && e.status === 401 && a.provider === "instagram";
    throw e;
  } finally {
    checked(
      await db()
        .from("connect_accounts")
        .update({
          lease_until: new Date().toISOString(),
          issue,
          ...(revoked && { secret: "" }),
          ...(!issue && { synced_at: start }),
        })
        .eq("id", a.id)
        .eq("lease_until", lease),
    );
  }
}

/**
 * Otorga la prueba Ecommerce de 30 días al primer sync exitoso de Jumpseller.
 * No lanza: los errores quedan en log. La función de BD es idempotente.
 */
async function grantJumpsellerEcommerceTrial(ownerId: string): Promise<void> {
  const admin = db();
  const { data, error } = await admin.rpc("grant_jumpseller_ecommerce_trial", {
    p_user: ownerId,
  });
  if (error) {
    console.error("[connect/jumpseller] grant_jumpseller_ecommerce_trial error:", error.message);
    return;
  }
  if (data?.ok) {
    console.info("[connect/jumpseller] prueba Ecommerce 30 días otorgada a", ownerId, "hasta", data.trial_ends_at);
  } else {
    console.info("[connect/jumpseller] prueba Ecommerce no otorgada:", data?.reason, "owner:", ownerId);
  }
}
export async function disconnect(a: Account) {
  // Local revocation must succeed even if the remote authorization already expired.
  if (a.provider === "jumpseller") {
    try {
      const c = await token(a);
      await Promise.allSettled(
        (c.hooks || [])
          .filter((h) => h.id)
          .map((h) =>
            api(
              a.provider,
              c.token,
              "hooks/" + h.id + ".json",
              undefined,
              "DELETE",
            ),
          ),
      );
    } catch {}
  }
  checked(
    await db()
      .from("connect_accounts")
      .delete()
      .eq("id", a.id)
      .eq("owner_id", a.owner_id),
  );
}
// Reels remain disabled until a validated video asset is available.
export function mediaContainer(
  asset: { kind: "image" | "reel"; url: string },
  caption: string,
) {
  return asset.kind === "image"
    ? { image_url: asset.url, caption }
    : { video_url: asset.url, media_type: "REELS", caption };
}
export async function publish(
  a: Account,
  coupon: {
    id: string;
    title: string;
    business_name: string;
    discount_percentage: number;
    expires_campaign_at: string | null;
  },
) {
  if (a.provider !== "instagram") throw new Failure("Proveedor no admitido", 400);
  const current = checked(await db().from("coupons")
    .select("id,title,business_name,discount_percentage,expires_campaign_at,store_discount_state,generated_image_url")
    .eq("id", coupon.id).eq("user_id", a.owner_id).eq("is_public", true).maybeSingle());
  if (!current) throw new Failure("La promoción debe ser pública", 409);
  if (current.expires_campaign_at && Date.parse(current.expires_campaign_at) <= Date.now())
    throw new Failure("La promoción venció", 409);
  const linked = checked(await db().from("connect_offers").select("product_id").eq("coupon_id",coupon.id).maybeSingle());
  if (linked && !["confirmed_in_store","order_associated"].includes(current.store_discount_state ?? ""))
    throw new Failure("Configura y confirma el descuento en la tienda antes de publicar.",409);
  if (current.generated_image_url && !current.generated_image_url.startsWith("/api/coupon-image?") &&
      !/^\/api\/creative\/cover-piece\/[a-f0-9-]{36}\/[a-f0-9]{64}$/i.test(current.generated_image_url))
    throw new Failure("Selecciona una pieza Creative guardada como portada para publicar con QR.",409);
  coupon = current;
  const c = await token(a);
  const record = { account_id: a.id, coupon_id: coupon.id };
  const post = checked(
    await db().from("connect_posts").insert(record).select("id").single(),
  );
  let submitted = false;
  try {
    const caption = [
      coupon.business_name,
      coupon.title,
      coupon.discount_percentage + "% de descuento",
      base + "/cupon/" + coupon.id + "?canal=instagram",
    ].join("\n");
    const { id } = await api(
      "instagram",
      c.token,
      a.external_id + "/media",
      mediaContainer(
        { kind: "image", url: base + "/api/connect/image/" + post.id },
        caption,
      ),
    );
    if (!id) throw new Failure("Imagen rechazada");
    checked(
      await db()
        .from("connect_posts")
        .update({ container_id: id })
        .eq("id", post.id),
    );
    for (let i = 0; i < 10; i++) {
      const status = await api(
        "instagram",
        c.token,
        id + "?fields=status_code",
      );
      if (status.status_code === "FINISHED") {
        submitted = true;
        const result = await api(
          "instagram",
          c.token,
          a.external_id + "/media_publish",
          { creation_id: id },
        );
        if (!result.id)
          throw new Failure("Revisa Instagram antes de reintentar");
        checked(
          await db()
            .from("connect_posts")
            .update({ media_id: result.id, status: "published" })
            .eq("id", post.id),
        );
        return;
      }
      if (status.status_code !== "IN_PROGRESS") break;
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    throw new Failure("Instagram no terminó de preparar la imagen");
  } catch (e) {
    // Never repeat media_publish automatically after an ambiguous response.
    if (submitted)
      await db()
        .from("connect_posts")
        .update({ status: "review" })
        .eq("id", post.id);
    else await db().from("connect_posts").delete().eq("id", post.id);
    throw e;
  }
}
