import { NextResponse, type NextRequest } from "next/server";
import { appChannelHeader, channelRequestHeaders } from "@/lib/runtime/appChannel";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  const headers = channelRequestHeaders(request.headers);
  request.headers.set("x-talktheme-channel", headers.get("x-talktheme-channel")!);
  // 앱은 소개 화면 없이 바로 템플릿에서 시작한다. 서버에서 옮기므로 이미 설치된 버전에도 적용된다.
  const article = request.nextUrl.pathname.startsWith("/guide/");
  if ((article || request.nextUrl.pathname === "/") && headers.get(appChannelHeader) === "android-play") {
    const target = request.nextUrl.clone();
    target.pathname = article ? "/guide" : "/template";
    const redirect = NextResponse.redirect(target, 307);
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  }
  const response = (request.nextUrl.pathname === "/admin" || request.nextUrl.pathname.startsWith("/admin/"))
    ? await updateSession(request)
    : NextResponse.next({ request: { headers } });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  // All pages need channel forwarding; only admin routes refresh authentication.
  matcher: ["/((?!api(?:/|$)|\\.well-known(?:/|$)|_next/static|_next/image|favicon.ico).*)"],
};
