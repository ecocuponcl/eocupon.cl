import { Account, open, Failure } from "./providers";

const apiUrl = "https://api.omnisend.com/api/";
const version = "2026-03-15";

async function post(key: string, path: string, payload: unknown) {
  const response = await fetch(apiUrl + path, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: "Omnisend-API-Key " + key,
      "Omnisend-Version": version,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403)
      throw new Failure("La API key de Omnisend no tiene acceso para esta operación.", 401);
    if (response.status === 429)
      throw new Failure("Omnisend limitó temporalmente las solicitudes.", 429);
    throw new Failure("Omnisend rechazó la sincronización del evento.", 502);
  }
}

type CouponData = {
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
  await post(key, "contacts", {
    firstName: name.shift() || "",
    lastName: name.join(" "),
    identifiers: [
      {
        type: "email",
        id: input.email,
        channels: { email: { status: "subscribed", statusChangedAt: input.consentAt } },
        consent: {
          source: "Ecocupon: activación de cupón",
          createdAt: input.consentAt,
          ...(input.ip && { ip: input.ip }),
          ...(input.userAgent && { userAgent: input.userAgent.slice(0, 500) }),
        },
      },
    ],
    customProperties: { ecocupon_coupon_code: input.coupon.coupon_code },
  });
  await post(key, "events", {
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
  input: { redemptionId: string; redeemedAt: string; email: string; coupon: CouponData },
) {
  const { token: key } = open(account);
  await post(key, "events", {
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
