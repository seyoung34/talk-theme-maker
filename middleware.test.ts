import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { middleware } from "./middleware";
import { updateSession } from "@/lib/supabase/middleware";
vi.mock("@/lib/supabase/middleware", () => ({ updateSession: vi.fn(async (request: NextRequest) => NextResponse.next({ request })) }));
beforeEach(() => vi.clearAllMocks());
it.each(["/", "/edit", "/credits", "/account", "/api/session", "/administrator"])("forwards channels without authentication on %s", async path => {
  const response = await middleware(new NextRequest(`https://talktheme.shop${path}`, { headers: { "x-talktheme-channel": "android-play", "user-agent": "Browser" } }));
  expect(updateSession).not.toHaveBeenCalled();
  expect(response.headers.get("x-middleware-request-x-talktheme-channel")).toBe("web");
});
it("recognizes the native UA and prevents shared caching", async () => {
  const response = await middleware(new NextRequest("https://talktheme.shop/credits", { headers: { "x-talktheme-channel": "web", "user-agent": "TalkThemeAndroid/1" } }));
  expect(response.headers.get("x-middleware-request-x-talktheme-channel")).toBe("android-play");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});
it.each(["/admin", "/admin/edit"])("preserves session refresh on %s", async path => {
  await middleware(new NextRequest(`https://talktheme.shop${path}`));
  expect(updateSession).toHaveBeenCalledOnce();
});
