import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

function normalizeHost(hostname) {
  return String(hostname || "").replace(/^\[|\]$/g, "").toLowerCase();
}

function isPrivateIpv4(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a === 192 && b === 0 && parts[2] === 2) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && parts[2] === 100) return true;
  if (a === 203 && b === 0 && parts[2] === 113) return true;
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export function isPrivateOrReservedIp(rawIp) {
  const ip = normalizeHost(rawIp);
  const family = isIP(ip);
  if (family === 4) return isPrivateIpv4(ip);
  if (family !== 6) return true;
  if (ip === "::" || ip === "::1") return true;
  const v4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (v4Mapped) return isPrivateIpv4(v4Mapped[1]);
  const v4MappedHex = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (v4MappedHex) {
    const hi = parseInt(v4MappedHex[1], 16);
    const lo = parseInt(v4MappedHex[2], 16);
    const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
    return isPrivateIpv4(ipv4);
  }
  const firstHextet = ip.split(":")[0] || "0";
  const head = parseInt(firstHextet, 16);
  if (!Number.isFinite(head)) return true;
  if ((head & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((head & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((head & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

export function isPrivateOrReservedHost(hostname) {
  const host = normalizeHost(hostname);
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa")
  ) {
    return true;
  }
  if (isIP(host)) return isPrivateOrReservedIp(host);
  return false;
}

export function parsePublicHttpsUrl(raw, allowedHosts) {
  if (!raw || typeof raw !== "string") return null;
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (isPrivateOrReservedHost(parsed.hostname)) return null;
  if (allowedHosts && allowedHosts.length > 0) {
    const host = normalizeHost(parsed.hostname);
    const matched = allowedHosts.some((candidate) => {
      const clean = normalizeHost(candidate);
      return clean && (host === clean || host.endsWith(`.${clean}`));
    });
    if (!matched) return null;
  }
  return parsed;
}

export async function assertPublicHttpsUrl(raw, options = {}) {
  const parsed = parsePublicHttpsUrl(raw, options.allowedHosts);
  if (!parsed) throw new Error("URL externa no permitida");
  const host = normalizeHost(parsed.hostname);
  if (!isIP(host)) {
    const resolve = options.lookup ?? dnsLookup;
    const records = await resolve(host, { all: true }).catch(() => []);
    if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new Error("Destino de red no permitido");
    }
  }
  return parsed;
}

export function isAllowedSupabaseLogoUrl(raw, supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  let supabaseHost = "";
  if (supabaseUrl) {
    try {
      supabaseHost = new URL(supabaseUrl).hostname;
    } catch {
      supabaseHost = "";
    }
  }
  const allowed = ["supabase.co", supabaseHost].filter(Boolean);
  const parsed = parsePublicHttpsUrl(raw, allowed);
  if (!parsed) return false;
  return parsed.pathname.startsWith("/storage/v1/object/public/logos/");
}
