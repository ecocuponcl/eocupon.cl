import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/site-url";
import {
  buildSafeFallbackErrorUrl,
  buildVerifiedClientErrorUrl,
  filterSupabaseAuthCookies,
  isSafeOAuthRedirectUri,
  isValidUuid,
} from "./security";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;

export async function getVerifiedOAuthRedirectUri(
  authorizationId: string,
  cookieHeader: string | null,
): Promise<string | null> {
  if (!isValidUuid(authorizationId)) return null;
  const authCookies = filterSupabaseAuthCookies(cookieHeader);
  if (!authCookies) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/auth/v1/oauth/authorizations/${encodeURIComponent(authorizationId)}`,
      {
        method: "GET",
        headers: {
          Cookie: authCookies,
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        },
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { redirect_uri?: unknown } | null;
    const safe = isSafeOAuthRedirectUri(data?.redirect_uri);
    return safe ? safe.toString() : null;
  } catch {
    return null;
  }
}

export async function handleOAuthApprove(req: NextRequest, fallbackPath: string) {
  const origin = req.headers.get("origin");
  const siteOrigin = new URL(SITE_URL).origin;
  const reqOrigin = req.nextUrl.origin;
  if (!origin || (origin !== reqOrigin && origin !== siteOrigin)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sesión requerida" }, { status: 401 });
  }

  let body: FormData;
  try {
    body = await req.formData();
  } catch {
    return NextResponse.json({ error: "Body inválido" }, { status: 400 });
  }

  const authorizationId = body.get("authorization_id")?.toString().trim() ?? "";
  const state = body.get("state")?.toString() ?? "";

  if (!isValidUuid(authorizationId)) {
    return NextResponse.redirect(
      buildSafeFallbackErrorUrl(SITE_URL, fallbackPath, "invalid_request"),
      302,
    );
  }

  const cookieHeader = filterSupabaseAuthCookies(req.headers.get("cookie"));
  const approveUrl = `${SUPABASE_URL}/auth/v1/oauth/consent/${encodeURIComponent(authorizationId)}/approve`;

  const supabaseResponse = await fetch(approveUrl, {
    method: "POST",
    headers: {
      Cookie: cookieHeader,
      "Content-Type": "application/json",
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    },
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });

  if (supabaseResponse.status === 302 || supabaseResponse.status === 301) {
    const location = supabaseResponse.headers.get("location");
    const safeLocation = isSafeOAuthRedirectUri(location);
    if (safeLocation) {
      return NextResponse.redirect(safeLocation.toString(), 302);
    }
  }

  console.error("[oauth] Supabase error:", supabaseResponse.status);

  const verifiedRedirectUri = await getVerifiedOAuthRedirectUri(
    authorizationId,
    req.headers.get("cookie"),
  );
  return NextResponse.redirect(
    buildVerifiedClientErrorUrl({
      siteUrl: SITE_URL,
      fallbackPath,
      verifiedRedirectUri,
      errorCode: "server_error",
      state,
    }),
    302,
  );
}
