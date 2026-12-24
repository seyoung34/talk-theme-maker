import { NextResponse, type NextRequest } from "next/server";
import { channelRequestHeaders } from "@/lib/runtime/appChannel";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  const headers = channelRequestHeaders(request.headers);
  request.headers.set("x-talktheme-channel", headers.get("x-talktheme-channel")!);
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
