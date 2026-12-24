import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { mobileCookie, mobileCookieOptions, mobileTarget } from "@/lib/auth/mobileOAuth";
import { finishOAuth } from "@/lib/auth/oauthCallback";

function verifiedParams(request: NextRequest) {
  try {
    const state = JSON.parse(request.cookies.get(mobileCookie)?.value ?? "null");
    const query = request.nextUrl.searchParams;
    const nonce = query.get("nonce");
    const code = query.get("code");
    if (!state || !(state.expires > Date.now()) || !nonce || !code ||
        query.has("error") || query.has("error_code") ||
        !timingSafeEqual(Buffer.from(state.nonce), Buffer.from(nonce))) return null;
    const params = new URLSearchParams(state.params);
    params.set("next", mobileTarget(params.get("next")));
    params.set("code", code);
    return params;
  } catch {
    // Malformed cookie or different byte lengths.
    return null;
  }
}

export async function GET(request: NextRequest) {
  const params = verifiedParams(request);
  const login = new URL("/login", request.url);
  login.searchParams.set("authError", "카카오 로그인을 다시 시도해 주세요.");
  const response = params ? await finishOAuth(params) : NextResponse.redirect(login);
  response.cookies.set(mobileCookie, "", { ...mobileCookieOptions, maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
