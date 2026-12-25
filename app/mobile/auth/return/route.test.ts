// @vitest-environment node
import { expect, it } from "vitest";
import { NextRequest } from "next/server";
import { authReturn } from "@/lib/runtime/nativeBridge";
import { GET } from "./route";

const nonce = "3f2b8c1e-5a4d-4e6f-8a7b-9c0d1e2f3a4b";
const code = "0b6f7c52-1111-4222-8333-444455556666";
const suffix = "#Intent;scheme=https;package=shop.talktheme.app;end";

async function open(query: string) {
  const response = GET(new NextRequest(authReturn + query));
  const html = await response.text();
  const decode = (value?: string) => value?.replaceAll("&amp;", "&");
  return {
    response, html,
    refresh: decode(html.match(/<meta http-equiv="refresh" content="0;url=([^"]*)">/)?.[1]),
    link: decode(html.match(/<a href="([^"]*)">앱으로 돌아가기<\/a>/)?.[1]),
  };
}

function expectInert({ html }: { html: string }) {
  expect(html).not.toMatch(/intent:|http-equiv="refresh"|<a |<script|onload|evil/i);
  expect(html).toContain("앱으로 돌아가 다시 로그인해 주세요");
}

it.each([
  ["code", { code, nonce }],
  ["error", { nonce, error: "access_denied" }],
  ["error with error_code", { nonce, error: "server_error", error_code: "bad_oauth_state" }],
])("returns %s to the app automatically and by button", async (_, params) => {
  const { html, refresh, link } = await open("?" + new URLSearchParams(params));
  expect(link).toMatch(/^intent:\/\/talktheme\.shop\/mobile\/auth\/return\?/);
  expect(link?.endsWith(suffix)).toBe(true);
  expect(refresh).toBe(link);
  expect(html).not.toMatch(/browser_fallback_url|<script/i);

  // Android rebuilds this https URL, which the app's deep link handler must accept.
  const delivered = link!.replace("intent://", "https://").slice(0, -suffix.length);
  expect(delivered.startsWith(authReturn + "?")).toBe(true);
  expect(Object.fromEntries(new URL(delivered).searchParams)).toEqual(params);
});

it("drops parameters outside the allowlist", async () => {
  const { html, link } = await open(
    `?code=${code}&nonce=${nonce}&next=//evil.com&error_description=%3Cscript%3Eevil&S.browser_fallback_url=https://evil.com`,
  );
  expect(link).toBe(`intent://talktheme.shop/mobile/auth/return?code=${code}&nonce=${nonce}${suffix}`);
  expect(html).not.toMatch(/evil|browser_fallback_url|next=|error_description/);
});

it.each([
  ["no parameters", ""],
  ["missing nonce", `?code=${code}`],
  ["missing nonce on error", "?error=access_denied"],
  ["nonce only", `?nonce=${nonce}`],
  ["error_code only", `?nonce=${nonce}&error_code=evil`],
  ["empty code", `?code=&nonce=${nonce}`],
  ["malformed nonce", `?code=${code}&nonce=evil`],
  ["repeated code", `?code=${code}&code=evil&nonce=${nonce}`],
  ["oversized code", `?code=${"a".repeat(513)}&nonce=${nonce}`],
  ["malformed error beside a valid code", `?code=${code}&nonce=${nonce}&error=%3Cevil%3E`],
])("shows only guidance for %s", async (_, query) => {
  expectInert(await open(query));
});

it.each([
  '"><script>evil()</script>',
  "' onload='evil()",
  "x;package=evil.app;end",
  "x#Intent;package=evil.app;end",
  "x&S.browser_fallback_url=https://evil.com",
  "x\n",
])("rejects injected value %j in every field", async (value) => {
  for (const key of ["code", "nonce", "error", "error_code"]) {
    const params = new URLSearchParams({ code, nonce, [key]: value });
    expectInert(await open("?" + params));
  }
});

it.each(["", `?code=${code}&nonce=${nonce}`])("keeps the security headers for %j", async (query) => {
  const { headers } = (await open(query)).response;
  expect(headers.get("cache-control")).toBe("no-store");
  expect(headers.get("referrer-policy")).toBe("no-referrer");
  expect(headers.get("x-content-type-options")).toBe("nosniff");
  const csp = headers.get("content-security-policy");
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain("script-src");
});
