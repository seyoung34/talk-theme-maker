import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { denyNonAdmin } from "@/lib/notices/adminApi";
import { parseTemplateBody, publicTemplate, thumbnailBucket, validThumbnailPath, type AiTemplateRow } from "./aiTemplates";

export function thumbnailUrl(admin: ReturnType<typeof createAdminClient>, path: string | null) {
  if (!validThumbnailPath(path)) return null;
  return path.startsWith("/") ? path : admin.storage.from(thumbnailBucket).getPublicUrl(path).data.publicUrl;
}
export async function listTemplates(publicOnly = false) {
  const admin = createAdminClient();
  let query = admin.from("ai_prompt_templates").select("id,slug,title,prompt_ko,subject_highlight,style_template_id,thumbnail_path,is_public,sort_order,created_at,updated_at").order("sort_order").order("created_at");
  if (publicOnly) query = query.eq("is_public", true);
  const { data, error } = await query;
  if (error) throw new Error("목록을 불러오지 못했습니다.");
  return (data as AiTemplateRow[]).map(row => publicOnly ? publicTemplate(row, thumbnailUrl(admin, row.thumbnail_path)) : { ...row, thumbnailUrl: thumbnailUrl(admin, row.thumbnail_path) });
}
export async function adminTemplates(request: Request, id?: string) {
  const denied = await denyNonAdmin();
  if (denied) return denied;
  try {
    if (request.method === "GET") return NextResponse.json({ templates: await listTemplates() }, { headers: { "Cache-Control": "private, no-store" } });
    if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: "식별자가 올바르지 않습니다." }, { status: 400 });
    const admin = createAdminClient();
    const auth = await getCurrentAdmin();
    let previous: AiTemplateRow | undefined;
    if (id) {
      const result = await admin.from("ai_prompt_templates").select("*").eq("id", id).maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) return NextResponse.json({ error: "템플릿을 찾을 수 없습니다." }, { status: 404 });
      previous = result.data;
    }
    if (request.method === "DELETE") {
      const { error } = await admin.rpc("delete_ai_prompt_template", { p_id: id!, p_actor: auth.user!.id });
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }
    let row: AiTemplateRow;
    try { row = parseTemplateBody(await request.json(), previous); }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "입력을 확인해 주세요." }, { status: 400 }); }
    if (row.is_public && row.thumbnail_path && !row.thumbnail_path.startsWith("/")) {
      const { data, error } = await admin.storage.from(thumbnailBucket).download(row.thumbnail_path);
      if (error || !data) return NextResponse.json({ error: "썸네일 파일을 찾을 수 없습니다." }, { status: 400 });
    }
    const { id: ignoredId, ...values } = row;
    void ignoredId;
    const mutation = id ? admin.from("ai_prompt_templates").update({ ...values, updated_by: auth.user!.id }).eq("id", id) : admin.from("ai_prompt_templates").insert({ ...values, created_by: auth.user!.id, updated_by: auth.user!.id });
    const { data, error } = await mutation.select().single();
    if (error) return NextResponse.json({ error: error.code === "23505" ? "이미 사용 중인 슬러그입니다." : "저장하지 못했습니다." }, { status: error.code === "23505" ? 400 : 500 });
    return NextResponse.json({ template: data }, { status: id ? 200 : 201 });
  } catch { return NextResponse.json({ error: "요청을 처리하지 못했습니다." }, { status: 500 }); }
}
