import { isPrivateOrReservedHost } from "../security/url.mjs";

const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/**
 * Valida URIs de retorno OAuth 2.1:
 *   - Solo HTTPS en dominios públicos (sin credenciales, sin fragmento #)
 *   - HTTP permitido únicamente en loopback explícito (localhost, 127.0.0.1, [::1])
 *     para clientes CLI locales.
 *   - Bloquea javascript:, data:, http:// público e IPs privadas/metadata.
 */
export function isSafeOAuthRedirectUri(raw: unknown): URL | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.username || url.password || url.hash) return null;
  const host = url.hostname.toLowerCase();
  const isLoopback = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  if (url.protocol === "http:") {
    return isLoopback ? url : null;
  }
  if (url.protocol === "https:") {
    if (isLoopback) return url;
    return isPrivateOrReservedHost(host) ? null : url;
  }
  return null;
}

/** Reenvía solo cookies de sesión Supabase (`sb-*`) hacia Auth; nunca eco_* ni terceros. */
export function filterSupabaseAuthCookies(cookieHeader: string | null): string {
  if (!cookieHeader) return "";
  return cookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter((part) => {
      const eq = part.indexOf("=");
      if (eq <= 0) return false;
      const name = part.slice(0, eq).trim();
      return /^sb-[a-z0-9_-]+$/i.test(name);
    })
    .join("; ");
}

export function buildSafeFallbackErrorUrl(
  siteUrl: string,
  fallbackPath: string,
  errorCode: string,
): string {
  const origin = new URL(siteUrl).origin;
  const url = new URL(fallbackPath, origin);
  url.searchParams.set("error", errorCode);
  return url.toString();
}

export function buildVerifiedClientErrorUrl(params: {
  siteUrl: string;
  fallbackPath: string;
  verifiedRedirectUri?: string | null;
  errorCode: string;
  description?: string;
  state?: string;
}): string {
  const safe = isSafeOAuthRedirectUri(params.verifiedRedirectUri);
  if (!safe) {
    return buildSafeFallbackErrorUrl(params.siteUrl, params.fallbackPath, params.errorCode);
  }
  safe.searchParams.set("error", params.errorCode);
  if (params.description) safe.searchParams.set("error_description", params.description);
  if (params.state) safe.searchParams.set("state", params.state);
  return safe.toString();
}

export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    const raw = Buffer.from(
      parts[1].replace(/-/g, "+").replace(/_/g, "/"),
      "base64",
    ).toString("utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export type JwtClaimValidation =
  | { ok: true; payload: Record<string, unknown>; isOAuthClient: boolean }
  | { ok: false; reason: string };

export function validateSupabaseJwtClaims(
  token: string,
  expectedIssuer: string,
  nowSec = Math.floor(Date.now() / 1000),
): JwtClaimValidation {
  const payload = decodeJwtPayload(token);
  if (!payload) return { ok: false, reason: "Token con formato inválido." };

  if (payload.iss !== expectedIssuer) {
    return {
      ok: false,
      reason: `Token emitido por un issuer no autorizado. Esperado: ${expectedIssuer}`,
    };
  }

  const exp = typeof payload.exp === "number" ? payload.exp : 0;
  if (!Number.isFinite(exp) || exp <= nowSec) {
    return {
      ok: false,
      reason: "Token expirado. El agente debe renovarlo con el refresh_token.",
    };
  }

  if (!isValidUuid(payload.sub)) {
    return { ok: false, reason: "Token sin sujeto válido." };
  }

  if (payload.role !== undefined && payload.role !== "authenticated") {
    return { ok: false, reason: "Rol de token no autorizado." };
  }

  const hasClientId = payload.client_id !== undefined && payload.client_id !== null;
  if (hasClientId) {
    if (!isValidUuid(payload.client_id)) {
      return { ok: false, reason: "Identificador de cliente OAuth inválido." };
    }
    if (!isValidUuid(payload.session_id)) {
      return { ok: false, reason: "Sesión OAuth inválida." };
    }
    if (typeof payload.scope === "string" && payload.scope.trim().length === 0) {
      return { ok: false, reason: "Scopes OAuth inválidos." };
    }
  }

  return { ok: true, payload, isOAuthClient: hasClientId };
}
