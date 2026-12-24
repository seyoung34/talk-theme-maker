// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { mobileCookie } from "@/lib/auth/mobileOAuth";
import { POST } from "@/app/api/auth/mobile-oauth/start/route";
import { GET as fallback } from "@/app/mobile/auth/return/route";
import { GET as web } from "../callback/route";
import { GET } from "./route";

const exchange = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({ auth: { exchangeCodeForSession: exchange } }),
}));
vi.mock("@/lib/billing/credits", () => ({ claimSignupBonusWithClient: vi.fn() }));
beforeEach(() => { exchange.mockReset().mockResolvedValue({ error: null }); });

const origin = "https://talktheme.shop";
async function start(next = "/edit") {
  const response = await POST(new Request(origin + "/api/auth/mobile-oauth/start", {
    method: "POST", headers: { origin, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ next }).toString(),
  }));
  expect(response.headers.get("set-cookie")).toMatch(/Secure.*HttpOnly.*SameSite=lax/i);
  const { nonce } = await response.json();
  const request = new NextRequest(origin + "/auth/mobile-complete?code=test&nonce=" + nonce);
  request.cookies.set(mobileCookie, response.cookies.get(mobileCookie)!.value);
  return request;
}

it("exchanges once and clears the WebView cookie", async () => {
  const request = await start();
  const response = await GET(request);
  expect(new URL(response.headers.get("location")!).pathname).toBe("/edit");
  expect(response.cookies.get(mobileCookie)?.maxAge).toBe(0);
  request.cookies.delete(mobileCookie);
  await GET(request);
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

it("serves inert fallback HTML", async () => {
  const response = fallback();
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.text()).not.toMatch(/script|code|nonce/i);
  expect(exchange).not.toHaveBeenCalled();
});

it("preserves the web callback", async () => {
  const response = await web(new NextRequest(origin + "/auth/callback?code=web&next=/edit"));
  expect(exchange).toHaveBeenCalledWith("web");
  expect(response.headers.get("location")).toContain("/edit");
});
