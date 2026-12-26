import { getCurrentUserOrNull } from "@/lib/billing/credits";
import { createAdminClient } from "@/lib/supabase/server";

async function preference(request?: Request) {
  const user = await getCurrentUserOrNull();
  if (!user) return Response.json({ platform: null }, { status: 401 });

  const admin = createAdminClient();
  if (request) {
    const body = await request.json().catch(() => null);
    if (!["android", "ios"].includes(body?.platform) || typeof body?.if_null !== "boolean") {
      return Response.json({ error: "잘못된 기기 설정입니다." }, { status: 400 });
    }
    let update = admin.from("profiles").update({ preferred_platform: body.platform }).eq("user_id", user.id);
    if (body.if_null) update = update.is("preferred_platform", null);
    const { data, error } = await update.select("preferred_platform").maybeSingle();
    if (error) return Response.json({ error: "기기 설정을 저장하지 못했습니다." }, { status: 500 });
    if (data) return Response.json({ platform: data.preferred_platform });
  }
  const { data, error } = await admin.from("profiles").select("preferred_platform").eq("user_id", user.id).maybeSingle();
  // The optional preference can lag behind the client during a rolling migration.
  if (!request && (error?.code === "42703" || error?.code === "PGRST204")) {
    return Response.json({ platform: null });
  }
  if (error) return Response.json({ error: "기기 설정을 읽지 못했습니다." }, { status: 500 });
  return Response.json({ platform: data?.preferred_platform ?? null });
}

export const GET = () => preference();
export const PATCH = (request: Request) => preference(request);
