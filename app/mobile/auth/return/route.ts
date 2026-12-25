import type { NextRequest } from "next/server";

// Every relayed value must match in full. None of these characters can end an
// HTML attribute, a query value, or the `#Intent;` section.
const patterns = {
  code: /^[A-Za-z0-9._~-]{1,512}$/,
  nonce: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,
  error: /^[A-Za-z0-9_.-]{1,64}$/,
  error_code: /^[A-Za-z0-9_.-]{1,64}$/,
};

function returnParams(query: URLSearchParams) {
  const params = new URLSearchParams();
  for (const [key, pattern] of Object.entries(patterns)) {
    const values = query.getAll(key);
    if (values.length === 0) continue;
    // Reject instead of dropping: a malformed error next to a code must not look like success.
    if (values.length > 1 || !pattern.test(values[0])) return null;
    params.set(key, values[0]);
  }
  return params.has("nonce") && (params.has("code") || params.has("error")) ? params : null;
}

// Naming the package opens the app even when Android has not approved the App Link domain.
// Do not add S.browser_fallback_url: Chromium then skips its "open app" prompt.
function intentUrl(params: URLSearchParams) {
  return `intent://talktheme.shop/mobile/auth/return?${params}#Intent;scheme=https;package=shop.talktheme.app;end`;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

// Keep the external browser outside the React layout, analytics and Supabase URL detection.
export function GET(request: NextRequest) {
  const params = returnParams(request.nextUrl.searchParams);
  const href = params && escapeHtml(intentUrl(params));
  // A meta refresh keeps the CSP free of scripts. Browsers may block it, so the link is required.
  const refresh = href ? `<meta http-equiv="refresh" content="0;url=${href}">` : "";
  const content = href
    ? `<h1>앱으로 돌아가는 중이에요</h1><p>자동으로 이동하지 않으면 아래 버튼을 눌러 주세요.</p><a href="${href}">앱으로 돌아가기</a>`
    : `<h1>로그인을 이어갈 수 없어요</h1><p>TalkTheme 앱으로 돌아가 다시 로그인해 주세요.</p>`;
  return new Response(`<!doctype html><html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">${refresh}<title>카카오 로그인 | TalkTheme</title>
<style>body{display:grid;place-items:center;min-height:100vh;min-height:100dvh;margin:0;text-align:center;color:#191b1f;background:#f5f6f7;font:1rem/1.6 system-ui,sans-serif}main{box-sizing:border-box;width:100%;max-width:24rem;padding:2rem 1.5rem;word-break:keep-all}h1{margin:0 0 .5rem;font-size:1.25rem;line-height:1.4}p{margin:0;color:#414751}a{display:block;margin-top:1.5rem;padding:.875rem 1rem;border-radius:.75rem;background:#191b1f;color:#fff;font-weight:600;text-decoration:none}a:focus-visible{outline:2px solid #191b1f;outline-offset:3px}</style>
</head><body><main>${content}</main></body></html>`, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  });
}
