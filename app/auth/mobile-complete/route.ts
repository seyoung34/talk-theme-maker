import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { mobileCookie, mobileCookieOptions, mobileTarget } from "@/lib/auth/mobileOAuth";
import { createClient } from "@/lib/supabase/server";
import { finishOAuth } from "@/lib/auth/oauthCallback";

function verifiedParams(request: NextRequest) {
  try {
    const state = JSON.parse(request.cookies.get(mobileCookie)?.value ?? "null");
    const query = request.nextUrl.searchParams;
    const nonce = query.get("nonce");
    if (!state || !(state.expires > Date.now()) || !nonce ||
        !timingSafeEqual(Buffer.from(state.nonce), Buffer.from(nonce))) return null;
    const params = new URLSearchParams(state.params);
    params.set("next", mobileTarget(params.get("next")));
    const code = query.get("code");
    if (code && !query.has("error") && !query.has("error_code")) params.set("code", code);
    return params;
  } catch {
    // Malformed cookie or different byte lengths.
    return null;
  }
}

async function hasVerifiedUser() {
  try {
    const client = await createClient();
    const { data, error } = await client.auth.getUser();
    return !error && Boolean(data.user);
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const params = verifiedParams(request);
  const login = new URL("/login", request.url);
  login.searchParams.set("authError", "카카오 로그인을 다시 시도해 주세요.");
  const destination = !request.cookies.has(mobileCookie) && await hasVerifiedUser()
    ? new URL("/account", request.url)
    : login;
  const response = params?.has("code") ? await finishOAuth(params) : NextResponse.redirect(destination);
  if (params) response.cookies.set(mobileCookie, "", { ...mobileCookieOptions, maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
