// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { mobileCookie } from "@/lib/auth/mobileOAuth";
import { addPolicyConsentToCallbackUrl } from "@/lib/policies/consent";
import { POST } from "@/app/api/auth/mobile-oauth/start/route";
import { GET as fallback } from "@/app/mobile/auth/return/route";
import { GET as web } from "../callback/route";
import { GET } from "./route";

const getUser = vi.hoisted(() => vi.fn());
const bonus = vi.hoisted(() => vi.fn());
const exchange = vi.hoisted(() => vi.fn());
const upsert = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({
    auth: { getUser, exchangeCodeForSession: exchange },
    from: () => ({ upsert }),
  }),
}));
vi.mock("@/lib/billing/credits", () => ({ claimSignupBonusWithClient: bonus, isSignupBonusUnavailableError: () => false }));
beforeEach(() => {
  upsert.mockReset().mockResolvedValue({ error: null });
  getUser.mockReset().mockResolvedValue({ data: { user: null } });
  exchange.mockReset().mockResolvedValue({ error: null });
});

const origin = "https://talktheme.shop";
async function start(next = "/edit", signup = false) {
  const callback = new URL("/auth/callback", origin);
  callback.searchParams.set("next", next);
  const params = signup ? new URL(addPolicyConsentToCallbackUrl(callback.href, "kakao_signup")).searchParams : callback.searchParams;
  const response = await POST(new Request(origin + "/api/auth/mobile-oauth/start", {
    method: "POST", headers: { origin, "content-type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  }));
  expect(response.headers.get("set-cookie")).toMatch(/Secure.*HttpOnly.*SameSite=lax/i);
  const { nonce } = await response.json();
  const request = new NextRequest(origin + "/auth/mobile-complete?code=test&nonce=" + nonce);
  request.cookies.set(mobileCookie, response.cookies.get(mobileCookie)!.value);
  return request;
}

it("preserves signup AI consent through the WebView cookie", async () => {
  await GET(await start("/edit", true));
  expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
    policy_type: "ai_generation", policy_version: "2026-12-07",
  }), expect.anything());
});

it("exchanges once and clears the WebView cookie", async () => {
  const request = await start();
  const response = await GET(request);
  expect(new URL(response.headers.get("location")!).pathname).toBe("/edit");
  expect(response.cookies.get(mobileCookie)?.maxAge).toBe(0);
  request.cookies.delete(mobileCookie);
  expect((await GET(request)).headers.get("location")).toContain("/login?");
  expect(exchange).toHaveBeenCalledExactlyOnceWith("test");
});

it.each(["nonce", "missing", "error", "expired"])("rejects %s", async (reason) => {
  const request = await start();
  if (reason === "missing") request.nextUrl.searchParams.delete("nonce");
  else if (reason === "expired") request.cookies.set(mobileCookie, '{"expires":1}');
  else request.nextUrl.searchParams.set(reason, crypto.randomUUID());
  expect((await GET(request)).headers.get("location")).toContain("/login?");
  expect(exchange).not.toHaveBeenCalled();
});

it.each(["//evil.com", "/credits", "/edit/../api/export", "/%5cevil.com"])("blocks %s", async (next) => {
  const response = await GET(await start(next));
  expect(response.headers.get("location")).toBe(new URL("/account", process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").href);
});

it("serves inert fallback HTML without return parameters", async () => {
  const response = fallback(new NextRequest(origin + "/mobile/auth/return"));
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.text()).not.toMatch(/script|code|nonce|intent:/i);
  expect(exchange).not.toHaveBeenCalled();
});

it("preserves the web callback", async () => {
  const response = await web(new NextRequest(origin + "/auth/callback?code=web&next=/edit"));
  expect(exchange).toHaveBeenCalledWith("web");
  expect(response.headers.get("location")).toContain("/edit");
});

it("returns a verified user to account on a stale launch without a cookie", async () => {
  const request = await start();
  request.cookies.delete(mobileCookie);
  getUser.mockResolvedValue({ data: { user: { id: "user" } }, error: null });
  expect((await GET(request)).headers.get("location")).toBe(origin + "/account");
  expect(exchange).not.toHaveBeenCalled();
});

it("preserves an in-flight login when another nonce is presented", async () => {
  const request = await start();
  const nonce = request.nextUrl.searchParams.get("nonce")!;
  request.nextUrl.searchParams.set("nonce", crypto.randomUUID());
  expect((await GET(request)).cookies.has(mobileCookie)).toBe(false);
  expect(getUser).not.toHaveBeenCalled();
  request.nextUrl.searchParams.set("nonce", nonce);
  expect((await GET(request)).cookies.get(mobileCookie)?.maxAge).toBe(0);
  expect(exchange).toHaveBeenCalledOnce();
});

it("only logs safe bonus failure diagnostics", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    bonus.mockRejectedValueOnce({ code: "42501", message: "access_token=secret", details: "nonce=secret" });
    await GET(await start());
    expect(log).toHaveBeenCalledWith(expect.any(String), { code: "42501", message: "Signup bonus RPC failed" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
  } finally {
    log.mockRestore();
  }
});

it.each([
  ["signup", 60, "signup"],
  ["signup", 61, "signin"],
  ["signin", 1, "signup"],
  ["signin", 86400, "signin"],
] as const)("Kakao %s tab with account age %i seconds records %s", async (tab, age, expected) => {
  const callback = origin + "/auth/callback?code=web";
  const url = tab === "signup" ? addPolicyConsentToCallbackUrl(callback, "kakao_signup") : callback;
  const created = Date.UTC(2026, 0, 1);
  exchange.mockResolvedValue({ error: null, data: { user: {
    app_metadata: { provider: "kakao" },
    created_at: new Date(created).toISOString(),
    last_sign_in_at: new Date(created + age * 1000).toISOString(),
  } } });
  const response = await web(new NextRequest(url));
  expect(response.cookies.get("tt_kakao_done")?.value).toBe(expected);
});

it("marks only successful Kakao returns and preserves the complete edit URL", async () => {
  const next = "/edit?template=basic&platform=ios&intent=download";
  const url = origin + "/auth/callback?code=web&next=" + encodeURIComponent(next);
  exchange.mockResolvedValue({ data: { user: { app_metadata: { provider: "kakao" } } }, error: null });
  const response = await web(new NextRequest(url));
  expect(response.cookies.get("tt_kakao_done")?.value).toBe("signin");
  expect(response.headers.get("location")).toContain(next);
  exchange.mockResolvedValue({ error: new Error() });
  expect((await web(new NextRequest(url))).cookies.has("tt_kakao_done")).toBe(false);
});
