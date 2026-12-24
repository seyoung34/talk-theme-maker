// Keep the external browser outside the React layout, analytics and Supabase URL detection.
export function GET() {
  return new Response(`<!doctype html><html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>카카오 로그인</title>
<style>body{display:grid;place-items:center;min-height:90vh;text-align:center;color:#312d42;font:1rem/1.7 system-ui}main{max-width:22rem;padding:2rem;word-break:keep-all}</style>
</head><body><main>앱으로 자동 복귀되지 않았다면 앱으로 돌아가 다시 시도해 주세요.</main></body></html>`, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
    },
  });
}
