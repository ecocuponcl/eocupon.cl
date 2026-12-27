import type { SupabaseClient } from "@supabase/supabase-js";
import { open, Failure, ready } from "./providers.ts";
import type { Account } from "./providers.ts";

const apiUrl = "https://api.omnisend.com/api/";
const version = "2026-03-15";

async function request(
  key: string,
  path: string,
  method: "GET" | "POST",
  payload?: unknown,
) {
  const response = await fetch(apiUrl + path, {
    method,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: "Omnisend-API-Key " + key,
      "Omnisend-Version": version,
      ...(payload !== undefined && { "Content-Type": "application/json" }),
    },
    ...(payload !== undefined && { body: JSON.stringify(payload) }),
  });
  if (!response.ok) {
    if (response.status === 401)
      throw new Failure("La API key de Omnisend es inválida o fue revocada.", 401);
    if (response.status === 403)
      throw new Failure(
        "La API key de Omnisend no tiene permisos suficientes (contactos y eventos).",
        403,
      );
    if (response.status === 429)
      throw new Failure("Omnisend limitó temporalmente las solicitudes.", 429);
    throw new Failure("Omnisend rechazó la sincronización del evento.", 502);
  }
}

/** Verifica contra Omnisend que la API key exista y tenga acceso de lectura. */
export async function verifyApiKey(key: string) {
  await request(key, "contacts?limit=1", "GET");
}

/** Verifica una cuenta Omnisend ya almacenada y descifrable con CONNECT_KEY. */
export async function verifyAccount(account: Account) {
  const { token: key } = open(account);
  await verifyApiKey(key);
}

/** Agrega etiquetas sin sobrescribir las etiquetas existentes del contacto en Omnisend. */
async function addTags(key: string, email: string, tags: string[]) {
  const clean = tags
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && t.length <= 100);
  if (!clean.length) return;
  await request(key, "contacts/tags", "POST", {
    tags: clean,
    emails: [email],
  });
}

function buildCouponTags(couponCode: string, stage: "activado" | "canjeado") {
  const normalizedCode = couponCode.trim().replace(/\s+/g, "-").slice(0, 60);
  return [
    "ecocupon",
    `ecocupon:${stage}`,
    ...(normalizedCode ? [`cupon:${normalizedCode}`] : []),
  ];
}

export type CouponData = {
  id: string;
  title: string;
  business_name: string;
  coupon_code: string;
};

export async function activated(
  account: Account,
  input: {
    instanceId: string;
    email: string;
    name: string;
    consentAt: string;
    ip?: string;
    userAgent?: string;
    coupon: CouponData;
  },
) {
  const { token: key } = open(account);
  const name = input.name.trim().split(/\s+/);
  await request(key, "contacts", "POST", {
    firstName: name.shift() || "",
    lastName: name.join(" "),
    identifiers: [
      {
        type: "email",
        id: input.email,
        channels: {
          email: { status: "subscribed", statusChangedAt: input.consentAt },
        },
        consent: {
          source: "Ecocupon: activación de cupón",
          createdAt: input.consentAt,
          ...(input.ip && { ip: input.ip }),
          ...(input.userAgent && { userAgent: input.userAgent.slice(0, 500) }),
        },
      },
    ],
    customProperties: {
      ecocupon_coupon_code: input.coupon.coupon_code,
      ecocupon_last_status: "activado",
      ecocupon_business: input.coupon.business_name,
    },
  });
  await addTags(
    key,
    input.email,
    buildCouponTags(input.coupon.coupon_code, "activado"),
  );
  await request(key, "events", "POST", {
    eventID: input.instanceId,
    eventTime: input.consentAt,
    eventName: "ecocupon_coupon_activated",
    origin: "api",
    contact: { email: input.email },
    properties: {
      coupon_id: input.coupon.id,
      coupon_title: input.coupon.title,
      coupon_code: input.coupon.coupon_code,
      business_name: input.coupon.business_name,
      source: "Ecocupon",
    },
  });
}

export async function redeemed(
  account: Account,
  input: {
    redemptionId: string;
    redeemedAt: string;
    email: string;
    coupon: CouponData;
  },
) {
  const { token: key } = open(account);
  // No reactivamos ni sobrescribimos el estado de suscripción en canje; solo
  // agregamos etiquetas y el evento comportamental si el contacto sigue activo.
  await addTags(
    key,
    input.email,
    buildCouponTags(input.coupon.coupon_code, "canjeado"),
  );
  await request(key, "events", "POST", {
    eventID: input.redemptionId,
    eventTime: input.redeemedAt,
    eventName: "ecocupon_coupon_redeemed",
    origin: "api",
    contact: { email: input.email },
    properties: {
      coupon_id: input.coupon.id,
      coupon_title: input.coupon.title,
      coupon_code: input.coupon.coupon_code,
      business_name: input.coupon.business_name,
      source: "Ecocupon",
    },
  });
}

type StoredAccount = Account & { issue?: string | null };

async function runWithIssueTracking(
  admin: SupabaseClient,
  account: StoredAccount,
  task: () => Promise<void>,
  context: string,
) {
  try {
    await task();
    if (account.issue) {
      await admin
        .from("connect_accounts")
        .update({ issue: null, synced_at: new Date().toISOString() })
        .eq("id", account.id);
    }
  } catch (err) {
    const issueMessage =
      err instanceof Failure
        ? err.message
        : "No se pudo sincronizar el evento con Omnisend.";
    console.error(`[${context}] ${issueMessage}`);
    await admin
      .from("connect_accounts")
      .update({ issue: issueMessage })
      .eq("id", account.id);
  }
}

export async function loadOmnisendAccount(
  admin: SupabaseClient,
  ownerId: string,
): Promise<StoredAccount | null> {
  const { data } = await admin
    .from("connect_accounts")
    .select("id,owner_id,provider,external_id,secret,issue")
    .eq("owner_id", ownerId)
    .eq("provider", "omnisend")
    .maybeSingle();
  return (data as StoredAccount | null) ?? null;
}

export async function dispatchOmnisendActivated(
  admin: SupabaseClient,
  account: StoredAccount,
  input: Parameters<typeof activated>[1],
) {
  if (!ready("omnisend")) return;
  await runWithIssueTracking(
    admin,
    account,
    () => activated(account, input),
    "coupon-instance",
  );
}

export async function dispatchOmnisendRedeemed(
  admin: SupabaseClient,
  account: StoredAccount,
  input: Parameters<typeof redeemed>[1],
) {
  if (!ready("omnisend")) return;
  await runWithIssueTracking(
    admin,
    account,
    () => redeemed(account, input),
    "redeem",
  );
}
