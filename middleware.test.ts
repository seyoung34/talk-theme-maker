import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { config, middleware } from "./middleware";
import { updateSession } from "@/lib/supabase/middleware";
vi.mock("@/lib/supabase/middleware", () => ({ updateSession: vi.fn(async (request: NextRequest) => NextResponse.next({ request })) }));
beforeEach(() => vi.clearAllMocks());
it.each(["/", "/edit", "/credits", "/account", "/administrator"])("forwards channels without authentication on %s", async path => {
  const response = await middleware(new NextRequest(`https://talktheme.shop${path}`, { headers: { "x-talktheme-channel": "android-play", "user-agent": "Browser" } }));
  expect(updateSession).not.toHaveBeenCalled();
  expect(response.headers.get("x-middleware-request-x-talktheme-channel")).toBe("web");
});
it("recognizes the native UA and prevents shared caching", async () => {
  const response = await middleware(new NextRequest("https://talktheme.shop/credits", { headers: { "x-talktheme-channel": "web", "user-agent": "TalkThemeAndroid/1" } }));
  expect(response.headers.get("x-middleware-request-x-talktheme-channel")).toBe("android-play");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});
it("keeps install articles out of Play", async () => {
  const response = await middleware(new NextRequest("https://talktheme.shop/guide/iphone-ktheme", { headers: { "user-agent": "TalkThemeAndroid/1" } }));
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe("https://talktheme.shop/guide");
});
it("opens the app at the template tab and keeps the query", async () => {
  const response = await middleware(new NextRequest("https://talktheme.shop/?utm_source=play", { headers: { "user-agent": "TalkThemeAndroid/1" } }));
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe("https://talktheme.shop/template?utm_source=play");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});
it.each([["/", "Browser"], ["/guide", "TalkThemeAndroid/1"]])("does not redirect %s for %s", async (path, userAgent) => {
  const response = await middleware(new NextRequest(`https://talktheme.shop${path}`, { headers: { "user-agent": userAgent } }));
  expect(response.headers.get("location")).toBeNull();
});
it.each(["/admin", "/admin/edit"])("preserves session refresh on %s", async path => {
  await middleware(new NextRequest(`https://talktheme.shop${path}`));
  expect(updateSession).toHaveBeenCalledOnce();
});

describe("서버 세션을 읽는 페이지는 모두 matcher 안에 있다", () => {
  const appDir = path.resolve(import.meta.dirname, "app");
  const serverSessionImports = ["requireAdmin", "getCurrentAdmin", "@/lib/supabase/server", "@/lib/supabase/auth"];

  function collectPageRoutes(dir: string, segments: string[] = []): { route: string; file: string }[] {
    const found: { route: string; file: string }[] = [];
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (item.isDirectory()) {
        // 라우트 그룹 `(name)`은 URL에 나타나지 않는다. 동적 세그먼트는 임의 값으로 채운다.
        const segment = item.name.startsWith("(") ? null : item.name.replace(/^\[+|\]+$/g, "");
        found.push(...collectPageRoutes(path.join(dir, item.name), segment ? [...segments, segment] : segments));
        continue;
      }
      if (item.name === "page.tsx") found.push({ route: `/${segments.join("/")}`, file: path.join(dir, item.name) });
    }
    return found;
  }

  const sessionPages = collectPageRoutes(appDir).filter(({ file }) => {
    const source = readFileSync(file, "utf8");
    return serverSessionImports.some((token) => source.includes(token));
  });

  it("찾아낸 페이지가 하나 이상이다", () => {
    // 탐색이 조용히 실패하면 아래 검사가 공회전한다.
    expect(sessionPages.length).toBeGreaterThan(0);
  });

  it("전부 세션 갱신 대상이다", async () => {
    for (const { route } of sessionPages) {
      vi.clearAllMocks();
      await middleware(new NextRequest(`https://talktheme.shop${route}`));
      expect(updateSession, route).toHaveBeenCalledOnce();
    }
  });
});

it.each(["/api", "/api/session", "/api/theme-assets/signed-urls", "/.well-known", "/.well-known/jwks.json", "/_next/static/chunk.js"])("excludes %s from channel middleware", pathname => {
  expect(unstable_doesMiddlewareMatch({ config, url: `https://talktheme.shop${pathname}` })).toBe(false);
});
it.each(["/account", "/credits", "/admin/edit"])("includes %s in channel middleware", pathname => {
  expect(unstable_doesMiddlewareMatch({ config, url: `https://talktheme.shop${pathname}` })).toBe(true);
});
