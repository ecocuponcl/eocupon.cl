import { after, NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import {
  authorize,
  base,
  decodeSignedRequest,
  exchange,
  Failure,
  hash,
  identity,
  Provider,
  ready,
  seal,
} from "@/lib/connect/providers";
import {
  checked,
  db,
  disconnect,
  message,
  publish,
  sync,
  verifyPubloraConnection,
} from "@/lib/connect/service";
import { webhook } from "@/lib/connect/hooks";
import { verifyApiKey } from "@/lib/connect/omnisend";
import { GET as render } from "@/app/api/coupon-image/route";
import sharp from "sharp";
import { creative } from "@/lib/creative/service";
import { readEffectivePlan } from "@/lib/plan-gate";

// ---------------------------------------------------------------------------
// Gates de plan por proveedor
//   instagram → Pro o Business
//   jumpseller → Business (o Pro para iniciar el flujo OAuth; la prueba se otorga al sync)
//   omnisend   → sin restricción de plan
// ---------------------------------------------------------------------------
async function assertProviderPlan(supabase: any, uid: string, p: Provider, action?: string): Promise<void> {
  if (p === "omnisend") return; // sin restricción de plan

  const plan = await readEffectivePlan(supabase, uid);

  if (p === "instagram" && plan === "free") {
    throw new Failure(
      "Conectar Instagram requiere Emprendedor o superior. Actualiza tu plan en Mi cuenta.",
      403,
    );
  }
  if (p === "jumpseller") {
    // "start" y "callback" del flujo OAuth: se permite con plan pro para que el comercio
    // pueda completar la autorización y recibir la prueba Ecommerce de 30 días.
    // "sync": también se permite con pro porque la prueba se otorga dentro del sync.
    // "link": requiere business confirmado (ya tiene la prueba activa o plan pagado).
    if ((action === "start" || action === "sync") && plan === "pro") {
      return; // permitir: la prueba se otorgará al primer sync exitoso
    }
    if (plan !== "business" && plan !== "agencia") {
      throw new Failure(
        "Conectar Jumpseller requiere Ecommerce o Agencia. Actualiza tu plan en Mi cuenta.",
        403,
      );
    }
  }
  if (p === "publora" && plan === "free") {
    throw new Failure(
      "La publicación social con Publora requiere el plan Instagram o superior.",
      403,
    );
  }
}

export const maxDuration = 120;
type Context = { params: Promise<{ path: string[] }> };
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const providers: Provider[] = ["jumpseller", "instagram", "omnisend", "publora"];
const oauthProviders: Provider[] = ["jumpseller", "instagram"];
async function image(id: string) {
  const post = checked(
    await db()
      .from("connect_posts")
      .select("coupon_id,account_id")
      .eq("id", id)
      .eq("status", "preparing")
      .gt("created_at", new Date(Date.now() - 900000).toISOString())
      .maybeSingle(),
  );
  if (!post) return new Response(null, { status: 404 });
  const account = checked(await db().from("connect_accounts").select("owner_id")
    .eq("id",post.account_id).eq("provider","instagram").maybeSingle());
  if (!account) return new Response(null,{status:404});
  const c = checked(
    await db()
      .from("coupons")
      .select("id,title,coupon_code,business_name,discount_percentage,expires_campaign_at,generated_image_url")
      .eq("user_id",account.owner_id)
      .eq("id", post.coupon_id)
      .eq("is_public", true)
      .maybeSingle(),
  );
  if (!c || (c.expires_campaign_at && Date.parse(c.expires_campaign_at) <= Date.now()))
    return new Response(null, { status: 404 });
  const query = new URLSearchParams({
    title: c.title || "Cupón",
    business: c.business_name,
    code: c.coupon_code,
    discount: String(c.discount_percentage),
    url: base + "/cupon/" + c.id + "?canal=instagram",
  });
  const artwork = c.generated_image_url;
  const match = artwork?.match(/^\/api\/creative\/cover-piece\/([a-f0-9-]{36})\/([a-f0-9]{64})$/i);
  let png: Response;
  if (match) {
    const piece = checked(await db().from("coupon_creatives").select("generation_id").eq("id",match[1]).maybeSingle());
    if (!piece) return new Response(null,{status:404});
    const generation = checked(await db().from("creative_generations").select("id").eq("id",piece.generation_id)
      .eq("owner_id",account.owner_id).eq("coupon_id",c.id).eq("status","saved").maybeSingle());
    if (!generation) return new Response(null,{status:404});
    // Reusar la portada aprobada; el lector Creative valida vigencia, huella y visibilidad.
    try { png = await creative(new Request(base + artwork),["cover-piece",match[1],match[2]]); }
    catch { return new Response(null,{status:404}); }
  } else {
    if (artwork && !artwork.startsWith("/api/coupon-image?")) return new Response(null,{status:409});
    png = await render(new Request(base + "/api/coupon-image?" + query));
  }
  if (!png.ok) return new Response(null,{status:404});
  const jpeg = await sharp(Buffer.from(await png.arrayBuffer()),{limitInputPixels:24000000})
    .resize(1080,1350,{fit:"contain",background:"#ffffff"})
    .jpeg({ quality: 94 })
    .toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
  });
}
async function handle(req: NextRequest, ctx: Context) {
  const { path } = await ctx.params;
  const [name, action] = path;
  const p = name as Provider;
  const get = req.method === "GET";
  const q = req.nextUrl.searchParams;
  const callback = get && action === "callback" && oauthProviders.includes(p);
  try {
    if (get && name === "image" && /^[a-f0-9-]{36}$/.test(action))
      return await image(action);
    // ── Meta deauthorize callback (POST /api/connect/instagram/deauthorize) ──
    // Meta envía un signed_request cuando el usuario retira el permiso desde su
    // configuración de Facebook. payload.user_id es el Facebook User ID, que es
    // DISTINTO al IG Professional Account ID guardado en external_id. Para resolver
    // la identidad correctamente buscamos por facebook_user_id (columna
    // añadida en migración 20261229100000).
    // La acción es revocar: eliminamos la fila de connect_accounts, lo que por
    // cascade elimina posts, eventos y visitas asociadas. Idempotente: 200 únicamente si se completó la operación.
    // https://developers.facebook.com/docs/facebook-login/guides/deauthorize-callback
    if (!get && name === "instagram" && action === "deauthorize") {
      const appSecret = process.env.META_APP_SECRET || "";
      if (!appSecret) return new Response(null, { status: 403 });
      const body = await req.text();
      const form = new URLSearchParams(body);
      const sr = form.get("signed_request");
      if (!sr) return new Response(null, { status: 400 });
      const payload = decodeSignedRequest(sr, appSecret);
      if (!payload) return new Response(null, { status: 403 });
      const facebookUserId = String(payload.user_id || "");
      if (!facebookUserId) return new Response(null,{status:400});
      {
        // payload.user_id es el ASID (App-Scoped User ID) — coincide con el campo `id`
        // de GET /me con el token del usuario, guardado en connect_accounts.facebook_user_id
        // al completar el callback OAuth. No hay fallback a external_id porque el IG
        // Professional Account ID es siempre distinto del ASID: usar ese fallback
        // causaría eliminaciones incorrectas de otras cuentas.
        const { data: accounts, error: findErr } = await db()
          .from("connect_accounts")
          .select("id")
          .eq("provider", "instagram")
          .eq("facebook_user_id", facebookUserId);
        if (findErr) return new Response(null,{status:503});
        if (accounts?.length) {
          // DELETE en cascade: elimina connect_posts, connect_events, connect_visits.
          const {error: deleteErr} = await db()
            .from("connect_accounts")
            .delete()
            .in("id", accounts.map((r) => r.id));
          if (deleteErr) return new Response(null,{status:503});
        }
      }
      return new Response(null, { status: 200 });
    }
    // ── Meta data deletion callback (POST /api/connect/instagram/deletion) ──
    // Obligatorio para apps con datos de usuarios. Meta requiere responder con
    // JSON {"url": "...", "confirmation_code": "..."} donde url es una página
    // pública donde el usuario puede verificar el estado de la eliminación.
    // https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback
    //
    // Implementación correcta:
    // 1. Registrar la solicitud en deletion_requests (seguimiento persistente,
    //    permite que /eliminacion-de-datos?code=X muestre un estado real).
    // 2. Buscar por facebook_user_id, sin confundirlo con el ID de Instagram.
    // 3. DELETE real de connect_accounts → cascade elimina posts, eventos y visitas.
    // 4. Marcar completed_at en la solicitud.
    // Idempotente: si el mismo user_id llega de nuevo, upsert por confirmation_code.
    if (!get && name === "instagram" && action === "deletion") {
      const appSecret = process.env.META_APP_SECRET || "";
      if (!appSecret) return new Response(null, { status: 403 });
      const body = await req.text();
      const form = new URLSearchParams(body);
      const sr = form.get("signed_request");
      if (!sr) return new Response(null, { status: 400 });
      const payload = decodeSignedRequest(sr, appSecret);
      if (!payload) return new Response(null, { status: 403 });
      const metaUserId = String(payload.user_id || "");
      // Código de confirmación estable por idempotencia: mismo user_id → mismo código.
      if (!metaUserId) return new Response(null,{status:400});
      const confirmationCode = hash("deletion:" + metaUserId).slice(0, 16);
      if (metaUserId) {
        // 1. Registrar solicitud. Upsert por confirmation_code para idempotencia:
        //    si llega dos veces, actualiza requested_at pero no duplica la fila.
        const { error: upsertErr } = await db()
          .from("deletion_requests")
          .upsert(
            {
              confirmation_code: confirmationCode,
              facebook_user_id: metaUserId,
              requested_at: new Date().toISOString(),
              completed_at: null,
              note: null,
            },
            { onConflict: "confirmation_code", ignoreDuplicates: false },
          );
        // No retornar un código que no se pudo registrar. Intentar la eliminación
        // igualmente y permitir que Meta reintente la solicitud si falla el registro.
        const registroFallido = Boolean(upsertErr);

        // 2. Localizar cuentas exclusivamente por facebook_user_id (ASID).
        //    Sin fallback a external_id: el IG Account ID no es el ASID.
        const { data: targets, error: findErr } = await db()
          .from("connect_accounts")
          .select("id")
          .eq("provider", "instagram")
          .eq("facebook_user_id", metaUserId);

        // 3. DELETE real solo si la búsqueda tuvo éxito.
        let deleteOk = false;
        let deleteNote: string | null = null;
        if (findErr) {
          deleteNote = "BD error al buscar: " + findErr.message;
        } else if (targets?.length) {
          const { error: delErr } = await db()
            .from("connect_accounts")
            .delete()
            .in("id", targets.map((r) => r.id));
          if (delErr) {
            deleteNote = "BD error al eliminar: " + delErr.message;
          } else {
            deleteOk = true;
          }
        } else {
          // Sin cuentas para ese ASID — puede ser idempotente (ya fueron eliminadas)
          // o que el usuario nunca conectó Instagram. No es un error.
          deleteOk = true;
        }

        // 4. Marcar completed_at solo si la eliminación fue exitosa o no había datos.
        //    Si hubo error de BD, dejar pending para diagnóstico manual.
        const {error: trackingErr} = await db()
          .from("deletion_requests")
          .update({
            completed_at: deleteOk ? new Date().toISOString() : null,
            note: deleteNote,
          })
          .eq("confirmation_code", confirmationCode);
        if (registroFallido || trackingErr || !deleteOk)
          return new Response(null,{status:503});
      }
      return NextResponse.json({
        url: base + "/eliminacion-de-datos?code=" + confirmationCode,
        confirmation_code: confirmationCode,
      });
    }
    if (name === "instagram" && action === "webhook" && get) {
      if (
        q.get("hub.mode") === "subscribe" &&
        process.env.META_WEBHOOK_VERIFY_TOKEN &&
        q.get("hub.verify_token") === process.env.META_WEBHOOK_VERIFY_TOKEN
      )
        return new Response(q.get("hub.challenge"), {
          headers: { "Content-Type": "text/plain" },
        });
      return json({}, 403);
    }
    if (
      !get &&
      oauthProviders.includes(p) &&
      (action === "webhook" ||
        (name === "jumpseller" && action === "uninstall"))
    )
      return await webhook(req, path);
    const {
      data: { user },
    } = await (await createClient()).auth.getUser();
    if (!user) return json({ error: "Inicia sesión" }, 401);
    const uid = user.id;
    // Guardamos el cliente para reutilizarlo en assertProviderPlan
    const supabase = await createClient();
    const accounts = () =>
      db().from("connect_accounts").select().eq("owner_id", uid);
    const coupons = () =>
      db()
        .from("coupons")
        .select(
          "id,title,coupon_code,business_name,discount_percentage,expires_campaign_at,is_public",
        )
        .eq("user_id", uid);
    if (get && name === "status") {
      const list = checked(await accounts());
      const ids = list.map((a) => a.id);
      const effective = await readEffectivePlan(supabase, uid);
      // Mismo alcance del catálogo comercial MCP: únicamente Jumpseller propio y plan habilitado.
      const catalogIds = effective === "business" || effective === "agencia"
        ? list.filter((a) => a.provider === "jumpseller").map((a) => a.id)
        : [];
      const search = (q.get("q") || "")
        .trim()
        .replace(/[,()%\\]/g, " ")
        .trim()
        .slice(0, 80);
      const page = Math.max(0, Number(q.get("page") || 0) || 0);
      const productId = (q.get("product") || "").trim();
      const productColumns =
        "id,title,sku,stock,variant,price,discount_price,image_url,description,permalink";
      let productsQuery = db()
        .from("connect_products")
        .select(productColumns, { count: "exact" })
        .in("account_id", catalogIds);
      if (search) {
        productsQuery = productsQuery.or(
          `title.ilike.%${search}%,sku.ilike.%${search}%`,
        );
      }
      const [items, selectedItem, posts, offers, metrics, cs] = await Promise.all([
        productsQuery
          .order("title")
          .order("id")
          .range(page * 50, page * 50 + 49),
        /^[a-f0-9-]{36}$/i.test(productId) && catalogIds.length
          ? db()
              .from("connect_products")
              .select(productColumns)
              .in("account_id", catalogIds)
              .eq("id", productId)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        db()
          .from("connect_posts")
          .select("coupon_id,created_at,status,reach")
          .in("account_id", ids),
        db()
          .from("connect_offers")
          .select(
            "coupon_id,product_id,connect_products!inner(account_id,title)",
          )
          .in("connect_products.account_id", ids),
        db().rpc("connect_metrics", { owner: uid }),
        coupons().order("created_at", { ascending: false }),
      ]);
      return json({
        plan: effective,
        accounts: providers.map((provider) => {
          const a = list.find((x) => x.provider === provider);
          return {
            provider,
            enabled: ready(provider),
            label: a?.label,
            synced: a?.synced_at,
            issue: a?.issue,
            busy: a && Date.parse(a.lease_until) > Date.now(),
          };
        }),
        products: checked(items),
        selectedProduct: checked(selectedItem),
        count: items.count,
        posts: checked(posts),
        offers: checked(offers),
        metrics: checked(metrics),
        coupons: checked(cs).filter(coupon => coupon.discount_percentage > 0).map((coupon) => ({
          ...coupon,
          publishable:
            coupon.is_public &&
            (!coupon.expires_campaign_at ||
              Date.parse(coupon.expires_campaign_at) > Date.now()),
        })),
      });
    }
    if (!providers.includes(p)) return json({}, 404);
    if (!get && req.headers.get("origin") !== new URL(base).origin)
      return json({}, 403);
    if (!get && action === "start") {
      if (p === "omnisend" || p === "publora")
        throw new Failure("Este proveedor se conecta con una API key", 400);
      // Gate de plan: instagram→Pro+, jumpseller→Pro+(start permite prueba), Business(sync/link)
      await assertProviderPlan(supabase, uid, p, "start");
      if (!ready(p)) throw new Failure("Pendiente de configuración", 503);
      const state = randomBytes(32).toString("hex");
      checked(
        await db()
          .from("connect_states")
          .insert({ digest: hash(state), provider: p, owner_id: uid }),
      );
      const response = json({ url: authorize(p, state) });
      response.cookies.set("eco_" + p, state, {
        httpOnly: true,
        secure: base.startsWith("https:"),
        sameSite: "lax",
        maxAge: 600,
        path: "/api/connect/" + p,
      });
      return response;
    }
    if (!get && p === "publora" && action === "connect") {
      await assertProviderPlan(supabase, uid, p);
      if (!ready(p)) throw new Failure("Conexión Publora deshabilitada", 503);
      const body = await req.json().catch(() => ({}));
      const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      const { count } = await verifyPubloraConnection(apiKey);
      const externalId = "key:" + hash(apiKey);
      const secret = seal({ token: apiKey }, uid + ":publora:" + externalId);
      const existing = checked(await accounts().eq("provider", p).maybeSingle());
      const values = {
        external_id: externalId,
        secret,
        issue: null,
        label: "Publora · " + count + " cuentas",
        synced_at: new Date().toISOString(),
      };
      if (existing) {
        checked(
          await db()
            .from("connect_accounts")
            .update(values)
            .eq("id", existing.id)
            .eq("owner_id", uid),
        );
      } else {
        checked(
          await db().from("connect_accounts").insert({
            ...values,
            owner_id: uid,
            provider: p,
          }),
        );
      }
      return json({ ok: true });
    }
    if (!get && p === "omnisend" && action === "connect") {
      if (!ready(p)) throw new Failure("Servicio no configurado", 503);
      const body = await req.json().catch(() => ({}));
      const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      if (apiKey.length < 16 || apiKey.length > 256)
        throw new Failure("Ingresa una API key válida de Omnisend");
      await verifyApiKey(apiKey);
      const now = new Date().toISOString();
      const externalId = "owner:" + hash(uid).slice(0, 40);
      const secret = seal(
        { token: apiKey },
        uid + ":omnisend:" + externalId,
      );
      const existing = checked(
        await accounts().eq("provider", "omnisend").maybeSingle(),
      );
      if (existing) {
        checked(
          await db()
            .from("connect_accounts")
            .update({ secret, issue: null, label: "Omnisend", synced_at: now })
            .eq("id", existing.id)
            .eq("owner_id", uid),
        );
      } else {
        checked(
          await db().from("connect_accounts").insert({
            owner_id: uid,
            provider: "omnisend",
            external_id: externalId,
            label: "Omnisend",
            secret,
            synced_at: now,
          }),
        );
      }
      return json({ ok: true });
    }
    if (callback) {
      const state = q.get("state"),
        code = q.get("code");
      if (
        !ready(p) ||
        !state ||
        !code ||
        state !== req.cookies.get("eco_" + p)?.value
      )
        throw new Failure("Autorización inválida");
      // Gate de plan también en el callback: si el plan cambió entre el inicio
      // del flujo OAuth y el callback, rechazamos aquí. Para jumpseller también
      // se permite pro en el callback (la prueba se activa en el sync posterior).
      await assertProviderPlan(supabase, uid, p, "start");
      const consumed = checked(
        await db()
          .from("connect_states")
          .delete()
          .eq("owner_id", uid)
          .eq("provider", p)
          .eq("digest", hash(state))
          .gt("expires_at", new Date().toISOString())
          .select("digest")
          .maybeSingle(),
      );
      if (!consumed) throw new Failure("Autorización vencida");
      const c = await exchange(p, code);
      const account = await identity(p, c);
      const secret = seal(c, uid + ":" + p + ":" + account.external_id);
      const existing = checked(await accounts().eq("provider", p).maybeSingle());
      if (existing && existing.external_id !== account.external_id) {
        await disconnect(existing);
      }
      // facebook_user_id = App-Scoped User ID (ASID) del usuario que autorizó la app.
      // Es el mismo identificador que Meta envía en payload.user_id del signed_request
      // de los callbacks /deauthorize y /deletion.
      // c.facebookUserId lo obtiene identity() desde me.id (campo `id` del endpoint /me).
      // c.business (client_business_id) es el Business ID — distinto, no sirve aquí.
      // Si identity() no pudo obtener me.id (edge case), no guardamos el campo
      // en lugar de guardar un valor incorrecto.
      const facebookUserId = c.facebookUserId ?? null;
      const a =
        existing && existing.external_id === account.external_id
          ? checked(
              await db()
                .from("connect_accounts")
                .update({ label: account.label, secret, issue: null, facebook_user_id: facebookUserId })
                .eq("id", existing.id)
                .eq("owner_id", uid)
                .select()
                .single(),
            )
          : checked(
              await db()
                .from("connect_accounts")
                .insert({ owner_id: uid, provider: p, ...account, secret, facebook_user_id: facebookUserId })
                .select()
                .single(),
            );
      after(async () => {
        await sync(a).catch(() => {});
      });
      return NextResponse.redirect(base + "/integraciones#comercios");
    }
    if (get) return json({}, 404);
    const a = checked(await accounts().eq("provider", p).maybeSingle());
    if (!a) throw new Failure("Conexión inexistente", 404);
    if (action === "disconnect") await disconnect(a);
    else if (action === "sync") {
      // sync de Jumpseller solo Business (o pro con prueba pendiente); sync de Instagram solo Pro+
      await assertProviderPlan(supabase, uid, p, "sync");
      await sync(a);
    }
    else if (
      (action === "link" && p === "jumpseller") ||
      (action === "publish" && p === "instagram")
    ) {
      // Gate de plan en las operaciones de escritura hacia el proveedor
      await assertProviderPlan(supabase, uid, p, action);
      const body = await req.json();
      const coupon = checked(
        await coupons().eq("id", body.coupon).maybeSingle(),
      );
      if (!coupon) throw new Failure("Cupón no disponible", 404);
      if (action === "publish") {
        if (coupon.discount_percentage === 0) throw new Failure("Comparte la inscripción desde Tarjeta de premios", 400);
        if (!ready(p))
          throw new Failure("Publicación pendiente de autorización", 403);
        await publish(a, coupon);
      } else {
        const product = checked(
          await db()
            .from("connect_products")
            .select("id")
            .eq("account_id", a.id)
            .eq("id", body.product)
            .maybeSingle(),
        );
        if (!product) throw new Failure("Producto no disponible", 404);
        checked(
          await db()
            .from("connect_offers")
            .upsert({ coupon_id: coupon.id, product_id: product.id }),
        );
      }
    } else return json({}, 404);
    return json({ ok: true });
  } catch (e) {
    if (callback)
      return NextResponse.redirect(
        base +
          "/integraciones?error=" +
          encodeURIComponent(message(e)) +
          "#comercios",
      );
    return json({ error: message(e) }, e instanceof Failure ? e.status : 503);
  }
}
export { handle as GET, handle as POST };
