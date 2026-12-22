import "server-only"
import { SITE_URL } from "../site-url"
import { fingerprint, offerFields, type Offer } from "../creative/offer"
import { base, Failure, hash, open, seal, type Account } from "../connect/providers"
import { checked, db } from "../connect/service"
import { createPost, getPost, isValidPubloraKey, listConnections } from "./client"
import { publoraCaps } from "./limits"

async function approvedCreative(owner: string, coupon: Offer, url: unknown, scheduledTime: string) {
  const prefix = SITE_URL + "/api/creative/public/"
  if (process.env.CREATIVE_ENABLED !== "true" ||
      (process.env.VERCEL_ENV === "production" && process.env.CREATIVE_PROVIDER === "demo") ||
      typeof url !== "string" || !url.startsWith(prefix) || !/^[a-f0-9]{64}$/.test(url.slice(prefix.length)))
    throw new Failure("Usa un enlace público de Creative de este sitio", 400)
  const link = checked(await db().from("creative_links")
    .select("piece_id,coupon_creatives!inner(creative_generations!inner(id))")
    .eq("token_hash", hash(url.slice(prefix.length)))
    .is("revoked_at", null).gt("expires_at", scheduledTime)
    .eq("coupon_creatives.creative_generations.owner_id", owner)
    .eq("coupon_creatives.creative_generations.coupon_id", coupon.id)
    .eq("coupon_creatives.creative_generations.status", "saved")
    .eq("coupon_creatives.creative_generations.offer_hash", fingerprint(coupon))
    .maybeSingle())
  if (!link) throw new Failure("Verifica la pieza guardada, la oferta y la vigencia del enlace", 409)
  return url
}

export async function connectPublora(owner: string, input: unknown) {
  const key = input || (process.env.PUBLORA_OWNER_ID === owner && process.env.PUBLORA_API_KEY)
  if (typeof key !== "string" || !isValidPubloraKey(key))
    throw new Failure("Verifica tu credencial de Publora", 400)
  const channels = await listConnections(key)
  if (!channels.length) throw new Failure("No hay canales autorizados en Publora", 409)
  const external_id = hash(key)
  const secret = seal({ token: key }, owner + ":publora:" + external_id)
  checked(
    await db()
      .from("connect_accounts")
      .insert({
        owner_id: owner,
        external_id,
        provider: "publora",
        label: "Publora",
        secret,
        synced_at: new Date().toISOString(),
      }),
  )
  return channels.length
}

export async function syncPublora(account: Account) {
  const key = open(account).token
  await listConnections(key)
  const posts = checked(
    await db()
      .from("publora_posts")
      .select("id,post_group_id")
      .eq("owner_id", account.owner_id)
      .eq("account_id", account.id)
      .eq("status", "scheduled")
      .not("post_group_id", "is", null),
  )
  for (const post of posts) {
    const [target] = await getPost(post.post_group_id, key)
    if (target.status === "published" || target.status === "failed") {
      checked(
        await db()
          .from("publora_posts")
          .update({ status: target.status, delivery: target.status })
          .eq("owner_id", account.owner_id)
          .eq("id", post.id)
          .select("id")
          .single(),
      )
    }
  }
}

export async function publoraAction(owner: string, action: string, body: Record<string, unknown>) {
  const client = db()
  if (action === "connect") return { channels: await connectPublora(owner, body.apiKey) }
  const account = checked(
    await client
      .from("connect_accounts")
      .select()
      .eq("owner_id", owner)
      .eq("provider", "publora")
      .maybeSingle(),
  )
  if (!account) throw new Failure("Primero vincula Publora", 409)
  const key = open(account).token
  const channels = await listConnections(key)
  if (action === "channels") {
    const posts = checked(
      await client
        .from("publora_posts")
        .select("coupon_id,channel_key,delivery,post_group_id")
        .eq("owner_id", owner)
        .eq("account_id", account.id)
        .order("created_at", { ascending: false })
        .limit(30),
    )
    return {
      posts,
      channels: channels.map((c) => ({
        id: c.platformId,
        name: c.displayName || c.username || c.platformId,
      })),
    }
  }
  const channel = channels.find((c) => c.platformId === body.channel)
  if (action !== "publish" || !channel || body.approved !== true || typeof body.coupon !== "string")
    throw new Failure("Selecciona y aprueba el destino de la publicación", 400)
  const coupon = checked(
    await client
      .from("coupons")
      .select(`${offerFields},updated_at` as const)
      .eq("user_id", owner)
      .eq("id", body.coupon)
      .eq("is_public", true)
      .maybeSingle(),
  )
  const scheduledTime = new Date(Date.now() + 120000).toISOString()
  if (
    !coupon ||
    coupon.updated_at !== body.version ||
    (coupon.expires_campaign_at && Date.parse(coupon.expires_campaign_at) <= Date.parse(scheduledTime))
  )
    throw new Failure("Actualiza el panel y aprueba un cupón público vigente", 409)
  const link = base + "/cupon/" + coupon.id + "?canal=publora"
  const query = new URLSearchParams({
    title: coupon.title || "Cupón",
    business: coupon.business_name,
    code: coupon.coupon_code,
    discount: String(coupon.discount_percentage),
    url: link,
  })
  const { updated_at, ...offer } = coupon
  const media = body.creativeUrl === undefined || body.creativeUrl === ""
    ? base + "/api/coupon-image?" + query
    : await approvedCreative(owner, offer, body.creativeUrl, scheduledTime)
  const payload = {
    content: [coupon.business_name, coupon.title, coupon.discount_percentage + "% de descuento", link].join(
      "\n",
    ),
    platforms: [channel.platformId],
    scheduledTime,
    mediaUrls: [media],
  }
  const reservation = checked(
    await client
      .from("publora_posts")
      .insert({
        owner_id: owner,
        account_id: account.id,
        channel_key: channel.platformId,
        coupon_id: coupon.id,
        scheduled_at: scheduledTime,
        offer_version: updated_at,
        delivery: "sending",
        channel_limit: Math.min(3, publoraCaps().accountsMax),
      })
      .select("id")
      .single(),
  )
  try {
    const post_group_id = await createPost(payload, key, reservation.id)
    checked(
      await client
        .from("publora_posts")
        .update({ post_group_id, delivery: "scheduled" })
        .eq("owner_id", owner)
        .eq("id", reservation.id)
        .select("id")
        .single(),
    )
    return { post_group_id, scheduledTime }
  } catch {
    checked(
      await client
        .from("publora_posts")
        .update({ delivery: "review" })
        .eq("id", reservation.id)
        .is("post_group_id", null),
    )
    throw new Failure("Resultado pendiente de revisión en Publora. No repitas el envío.", 503)
  }
}
