import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { sessionResponse } from "@/lib/supabase/sessionResponse";
import { hasSupabaseBrowserConfig } from "@/lib/supabase/config";

export async function GET() {
  return sessionResponse((await cookies()).getAll(), createClient, hasSupabaseBrowserConfig());
}
