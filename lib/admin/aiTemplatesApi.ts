import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { denyNonAdmin } from "@/lib/notices/adminApi";
import { BodyTooLargeError, readLimitedJson } from "./requestBody";
import { parseTemplateBody, publicTemplate, readExpectation, thumbnailBucket, validThumbnailPath, type AiTemplateExpectation, type AiTemplateRow } from "./aiTemplates";

export function thumbnailUrl(admin: ReturnType<typeof createAdminClient>, path: string | null) {
  if (!validThumbnailPath(path)) return null;
  return path.startsWith("/") ? path : admin.storage.from(thumbnailBucket).getPublicUrl(path).data.publicUrl;
}
const publicColumns = "id,slug,title,prompt_ko,subject_highlight,style_template_id,thumbnail_path,is_public,sort_order,created_at,updated_at";
/** A card body holds a 500-character prompt and a few short fields. */
const TEMPLATE_REQUEST_MAX_BYTES = 32768;
/** Latest saved version per style; numbers only, never the wording. One row per style, so the API row cap cannot hide a style. */
async function latestStyleVersions(admin: ReturnType<typeof createAdminClient>, styleIds: string[]) {
  return new Map(await Promise.all(styleIds.map(async (id): Promise<[string, number | null]> => {
    const { data, error } = await admin.from("ai_style_versions").select("version").eq("style_id", id).order("version", { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error("목록을 불러오지 못했습니다.");
    return [id, (data as { version: number } | null)?.version ?? null];
  })));
}
export async function listTemplates(publicOnly = false) {
  const admin = createAdminClient();
  let query = admin.from("ai_prompt_templates").select(publicOnly ? publicColumns : `${publicColumns},style_version`).order("sort_order").order("created_at").order("id");
  if (publicOnly) query = query.eq("is_public", true);
  const { data, error } = await query;
  if (error) throw new Error("목록을 불러오지 못했습니다.");
  const rows = data as unknown as AiTemplateRow[];
  if (publicOnly) return rows.map(row => publicTemplate(row, thumbnailUrl(admin, row.thumbnail_path)));
  const latest = await latestStyleVersions(admin, [...new Set(rows.flatMap(row => row.style_template_id ?? []))]);
  return rows.map(row => ({ ...row, thumbnailUrl: thumbnailUrl(admin, row.thumbnail_path), latestStyleVersion: latest.get(row.style_template_id ?? "") ?? null }));
}
export async function adminTemplates(request: Request, id?: string) {
  const response = await handleAdminTemplates(request, id);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isIdList = (value: unknown): value is string[] => Array.isArray(value) && value.length > 0 && value.length <= 200
  && value.every(id => typeof id === "string" && uuidPattern.test(id)) && new Set(value).size === value.length;
/** `ids` is the new order of every card; `expected` is the order the admin started from. */
export async function adminTemplateOrder(request: Request) {
  const response = await handleTemplateOrder(request);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
async function handleTemplateOrder(request: Request) {
  const denied = await denyNonAdmin();
  if (denied) return denied;
  try {
    let body: { ids?: unknown; expected?: unknown };
    try { body = (await readLimitedJson(request, TEMPLATE_REQUEST_MAX_BYTES) ?? {}) as typeof body; }
    catch (error) {
      if (error instanceof BodyTooLargeError) return NextResponse.json({ error: "요청 크기가 너무 큽니다." }, { status: 413 });
      throw error;
    }
    const { ids, expected } = body;
    if (!isIdList(ids) || !isIdList(expected) || ids.length !== expected.length || ids.some(id => !expected.includes(id)))
      return NextResponse.json({ error: "순서 목록이 올바르지 않습니다." }, { status: 400 });
    const auth = await getCurrentAdmin();
    const { data, error } = await createAdminClient().rpc("reorder_ai_prompt_templates", { p_ids: ids, p_expected: expected, p_actor: auth.user!.id });
    if (error) throw error;
    return data ? NextResponse.json({ ok: true }) : changedElsewhere();
  } catch { return NextResponse.json({ error: "순서를 저장하지 못했습니다." }, { status: 500 }); }
}
const changedElsewhere = () => NextResponse.json({ error: "다른 곳에서 카드가 바뀌었습니다. 목록을 새로고침한 뒤 다시 시도해 주세요." }, { status: 409 });
/**
 * Writes only the changed columns, and only while the card is still the row that was validated. The conditions are part of the UPDATE,
 * so a concurrent unpublish or style change makes it match nothing (null data) instead of being undone.
 */
async function updateUnchanged(admin: ReturnType<typeof createAdminClient>, previous: AiTemplateRow, next: AiTemplateRow, actor: string) {
  const changes = Object.fromEntries(Object.entries(next).filter(([column, value]) => value !== previous[column as keyof AiTemplateRow]));
  if (!Object.keys(changes).length) return { data: previous, error: null };
  let update = admin.from("ai_prompt_templates").update({ ...changes, updated_by: actor }).eq("id", previous.id).eq("is_public", previous.is_public).eq("updated_at", previous.updated_at!);
  for (const column of ["style_template_id", "style_version"] as const) {
    const value = previous[column];
    update = value === null ? update.is(column, null) : update.eq(column, value);
  }
  return update.select().maybeSingle();
}
async function handleAdminTemplates(request: Request, id?: string) {
  const denied = await denyNonAdmin();
  if (denied) return denied;
  try {
    if (request.method === "GET") return NextResponse.json({ templates: await listTemplates() });
    if (id && !uuidPattern.test(id)) return NextResponse.json({ error: "식별자가 올바르지 않습니다." }, { status: 400 });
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
    let expected: AiTemplateExpectation | null = null;
    try {
      const body = await readLimitedJson(request, TEMPLATE_REQUEST_MAX_BYTES);
      if (previous) {
        const read = readExpectation(body);
        expected = read.expected;
        // Compare before validating, so a stale screen hears "changed elsewhere" instead of a confusing field error.
        if (expected && (expected.styleTemplateId !== previous.style_template_id || expected.styleVersion !== previous.style_version || expected.isPublic !== previous.is_public)) return changedElsewhere();
        row = parseTemplateBody(read.changes, previous);
      } else row = parseTemplateBody(body);
    } catch (error) {
      if (error instanceof BodyTooLargeError) return NextResponse.json({ error: "요청 크기가 너무 큽니다." }, { status: 413 });
       return NextResponse.json({ error: error instanceof Error ? error.message : "입력을 확인해 주세요." }, { status: 400 }); }
    if (row.is_public && row.thumbnail_path && !row.thumbnail_path.startsWith("/")) {
      const { data, error } = await admin.storage.from(thumbnailBucket).download(row.thumbnail_path);
      if (error || !data) return NextResponse.json({ error: "썸네일 파일을 찾을 수 없습니다." }, { status: 400 });
    }
    const actor = auth.user!.id;
    const { data, error } = previous ? await updateUnchanged(admin, previous, row, actor)
      : await admin.from("ai_prompt_templates").insert({ ...row, created_by: actor, updated_by: actor }).select().single();
    if (error) {
      const message = error.code === "23503" ? "저장되지 않은 그림체 버전입니다."
        : error.code !== "23505" ? null
        : error.message?.includes("ai_prompt_templates_public_style_idx") ? "이 그림체를 쓰는 공개 카드가 이미 있습니다." : "이미 사용 중인 슬러그입니다.";
      return NextResponse.json({ error: message ?? "저장하지 못했습니다." }, { status: message ? 400 : 500 });
    }
    if (!data) return changedElsewhere();
    return NextResponse.json({ template: data }, { status: id ? 200 : 201 });
  } catch { return NextResponse.json({ error: "요청을 처리하지 못했습니다." }, { status: 500 }); }
}
