import type { NextRequest } from "next/server";
import { finishOAuth } from "@/lib/auth/oauthCallback";

export async function GET(request: NextRequest) {
  return finishOAuth(new URL(request.url).searchParams);
}
