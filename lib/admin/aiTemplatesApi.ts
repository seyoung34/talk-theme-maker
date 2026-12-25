import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { denyNonAdmin } from "@/lib/notices/adminApi";
import { parseTemplateBody, publicTemplate, thumbnailBucket, validThumbnailPath, type AiTemplateRow } from "./aiTemplates";

export function thumbnailUrl(admin: ReturnType<typeof createAdminClient>, path: string | null) {
  if (!validThumbnailPath(path)) return null;
  return path.startsWith("/") ? path : admin.storage.from(thumbnailBucket).getPublicUrl(path).data.publicUrl;
}
const publicColumns = "id,slug,title,prompt_ko,subject_highlight,style_template_id,thumbnail_path,is_public,sort_order,created_at,updated_at";
/** Latest saved version per style; numbers only, never the wording. */
async function latestStyleVersions(admin: ReturnType<typeof createAdminClient>) {
  const { data, error } = await admin.from("ai_style_versions").select("style_id,version").order("version", { ascending: false });
  if (error) throw new Error("목록을 불러오지 못했습니다.");
  const latest = new Map<string, number>();
  for (const row of data as { style_id: string; version: number }[]) if (!latest.has(row.style_id)) latest.set(row.style_id, row.version);
  return latest;
}
export async function listTemplates(publicOnly = false) {
  const admin = createAdminClient();
  let query = admin.from("ai_prompt_templates").select(publicOnly ? publicColumns : `${publicColumns},style_version`).order("sort_order").order("created_at");
  if (publicOnly) query = query.eq("is_public", true);
  const { data, error } = await query;
  if (error) throw new Error("목록을 불러오지 못했습니다.");
  const rows = data as unknown as AiTemplateRow[];
  if (publicOnly) return rows.map(row => publicTemplate(row, thumbnailUrl(admin, row.thumbnail_path)));
  const latest = await latestStyleVersions(admin);
  return rows.map(row => ({ ...row, thumbnailUrl: thumbnailUrl(admin, row.thumbnail_path), latestStyleVersion: latest.get(row.style_template_id ?? "") ?? null }));
}
export async function adminTemplates(request: Request, id?: string) {
  const response = await handleAdminTemplates(request, id);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
async function handleAdminTemplates(request: Request, id?: string) {
  const denied = await denyNonAdmin();
  if (denied) return denied;
  try {
    if (request.method === "GET") return NextResponse.json({ templates: await listTemplates() });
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
    if (error) {
      const message = error.code === "23503" ? "저장되지 않은 그림체 버전입니다."
        : error.code !== "23505" ? null
        : error.message?.includes("ai_prompt_templates_public_style_idx") ? "이 그림체를 쓰는 공개 카드가 이미 있습니다." : "이미 사용 중인 슬러그입니다.";
      return NextResponse.json({ error: message ?? "저장하지 못했습니다." }, { status: message ? 400 : 500 });
    }
    return NextResponse.json({ template: data }, { status: id ? 200 : 201 });
  } catch { return NextResponse.json({ error: "요청을 처리하지 못했습니다." }, { status: 500 }); }
}
