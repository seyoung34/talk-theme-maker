import { NextResponse } from "next/server";
import { mobileCookie, mobileCookieOptions, mobileTarget } from "@/lib/auth/mobileOAuth";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin ||
      request.headers.get("content-type") !== "application/x-www-form-urlencoded") {
    return new NextResponse(null, { status: 403 });
  }
  const body = await request.text();
  if (body.length > 1000) return new NextResponse(null, { status: 400 });
  const input = new URLSearchParams(body);
  const params = new URLSearchParams();
  for (const key of ["next", "policyConsent", "policyConsentSource", "minimumAgeConfirmation", "minimumAgeConfirmationSource", "aiConsent"]) {
    const value = input.get(key);
    if (value) params.set(key, value);
  }
  params.set("next", mobileTarget(params.get("next")));
  const nonce = crypto.randomUUID();
  const response = NextResponse.json({ nonce }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(mobileCookie, JSON.stringify({
    nonce, params: params.toString(), expires: Date.now() + mobileCookieOptions.maxAge * 1000,
  }), mobileCookieOptions);
  return response;
}
