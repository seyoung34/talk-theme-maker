import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { denyNonAdmin } from "@/lib/notices/adminApi";
import { fetchEngine, getEngineConfig, getEngineHeaders, readEngineJson } from "@/lib/theme/server/aiEngineProxy";
import { isEngineStyleTemplateId } from "@/lib/theme/engineResult/styleTemplates";
import { BodyTooLargeError, readLimitedJson } from "./requestBody";
import { STYLE_REQUEST_MAX_BYTES, STYLE_SCHEMA, parseStyleDefinition, styleLimits, type StyleDefinition, type StyleIssue, type StylePreview, type StyleVersion } from "./aiStyles";

// The wording is secret: every reply is uncacheable, and no error or log line may carry a database error object (its details quote the row).
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const failed = (cause?: unknown) => cause instanceof BodyTooLargeError ? json({ error: "요청 크기가 너무 큽니다." }, 413) : json({ error: "요청을 처리하지 못했습니다." }, 500);

async function guard(): Promise<Response | null> {
  const denied = await denyNonAdmin();
  denied?.headers.set("Cache-Control", "private, no-store");
  return denied;
}
async function readBody(request: Request, keys: string[]): Promise<Record<string, unknown> | null> {
  const body: unknown = await readLimitedJson(request, STYLE_REQUEST_MAX_BYTES);
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !keys.includes(key))) return null;
  return body as Record<string, unknown>;
}

type VersionRow = { version: number; definition: StyleDefinition; note: string; created_at: string };
/** Whole history, newest first. Pages by version number until version 1 or an empty page, so any API row cap is safe. */
async function readVersions(admin: ReturnType<typeof createAdminClient>, id: string): Promise<VersionRow[] | null> {
  const rows: VersionRow[] = [];
  for (;;) {
    let query = admin.from("ai_style_versions").select("version,definition,note,created_at").eq("style_id", id);
    if (rows.length) query = query.lt("version", rows[rows.length - 1].version);
    const { data, error } = await query.order("version", { ascending: false }).limit(500);
    if (error) return null;
    rows.push(...data as VersionRow[]);
    if (!data.length || rows[rows.length - 1].version <= 1) return rows;
  }
}

export async function getAdminStyle(id: string): Promise<Response> {
  try {
    const denied = await guard();
    if (denied) return denied;
    if (!isEngineStyleTemplateId(id)) return json({ error: "그림체 ID가 올바르지 않습니다." }, 400);
    const admin = createAdminClient();
    const [rows, card] = await Promise.all([
      readVersions(admin, id),
      admin.from("ai_prompt_templates").select("style_version").eq("style_template_id", id).eq("is_public", true).maybeSingle(),
    ]);
    if (!rows || card.error) return failed();
    return json({
      id, publishedVersion: (card.data as { style_version: number | null } | null)?.style_version ?? null,
      versions: rows.map((row): StyleVersion => ({ version: row.version, definition: row.definition, note: row.note, createdAt: row.created_at })),
    });
  } catch (cause) { return failed(cause); }
}

export async function createAdminStyleVersion(request: Request, id: string): Promise<Response> {
  try {
    const denied = await guard();
    if (denied) return denied;
    if (!isEngineStyleTemplateId(id)) return json({ error: "그림체 ID가 올바르지 않습니다." }, 400);
    const body = await readBody(request, ["baseVersion", "definition", "note"]);
    const note = body?.note === undefined ? "" : typeof body.note === "string" ? body.note.trim() : null;
    const base = body?.baseVersion;
    if (!body || typeof base !== "number" || !Number.isInteger(base) || base < 0 || base >= 1_000_000) return json({ error: "입력 형식이 올바르지 않습니다." }, 400);
    if (note === null || [...note].length > styleLimits.note) return json({ error: `메모는 ${styleLimits.note}자 이하로 입력해 주세요.` }, 400);
    const parsed = parseStyleDefinition(body.definition);
    if (!parsed.ok) return json({ error: "그림체 문구를 확인해 주세요.", issues: parsed.issues }, 400);
    const admin = createAdminClient();
    const conflict = () => json({ error: "다른 곳에서 새 버전이 저장되었습니다. 버전 이력을 확인한 뒤 다시 저장해 주세요." }, 409);
    const latest = await admin.from("ai_style_versions").select("version").eq("style_id", id).order("version", { ascending: false }).limit(1).maybeSingle();
    if (latest.error) return failed();
    if (((latest.data as { version: number } | null)?.version ?? 0) !== base) return conflict();
    const actor = (await getCurrentAdmin()).user!.id;
    const { error } = await admin.from("ai_style_versions").insert({ style_id: id, version: base + 1, definition: parsed.definition, note, created_by: actor });
    if (error) return error.code === "23505" ? conflict() : failed();
    return json({ id, version: base + 1 }, 201);
  } catch (cause) { return failed(cause); }
}

function readIssues(value: unknown): StyleIssue[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 40).flatMap(issue => issue && typeof issue.path === "string" && typeof issue.message === "string" ? [{ path: issue.path.slice(0, 100), message: issue.message.slice(0, 300) }] : []);
}
function readPreview(value: unknown): StylePreview | null {
  const { planner, images } = (value ?? {}) as { planner?: Record<string, unknown>; images?: Record<string, unknown> };
  if (typeof planner?.instructions !== "string" || typeof planner.input !== "string" || typeof images?.commonStyleLine !== "string" || typeof images.tabIcons !== "string") return null;
  return { planner: { instructions: planner.instructions, input: planner.input }, images: { commonStyleLine: images.commonStyleLine, tabIcons: images.tabIcons } };
}

/** Asks the engine to assemble the prompts for an unsaved draft. No model call, no storage. */
export async function previewAdminStyle(request: Request): Promise<Response> {
  try {
    const denied = await guard();
    if (denied) return denied;
    const body = await readBody(request, ["id", "definition", "concept"]);
    if (!body || !isEngineStyleTemplateId(body.id)) return json({ error: "입력 형식이 올바르지 않습니다." }, 400);
    const concept = typeof body.concept === "string" ? body.concept.trim() : "";
    if (!concept || concept.length > 500) return json({ error: "예시 문장은 1~500자로 입력해 주세요." }, 400);
    const parsed = parseStyleDefinition(body.definition);
    if (!parsed.ok) return json({ error: "그림체 문구를 확인해 주세요.", issues: parsed.issues }, 400);
    const { baseUrl } = getEngineConfig();
    if (!baseUrl) return json({ error: "엔진 서버가 설정되지 않았습니다." }, 503);
    const actor = (await getCurrentAdmin()).user!.id;
    let upstream: Response;
    let payload: unknown;
    try {
      upstream = await fetchEngine(`${baseUrl}/api/engine/style-preview`, {
        method: "POST", signal: request.signal, cache: "no-store",
        headers: { ...await getEngineHeaders(actor), "Content-Type": "application/json" },
        body: JSON.stringify({ style: { ...parsed.definition, schema: STYLE_SCHEMA, id: body.id, version: 1 }, concept }),
      });
      payload = await readEngineJson(upstream).catch(() => null);
    } catch { return json({ error: "엔진 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요." }, 502); }
    if (upstream.status === 404) return json({ error: "지금 엔진 버전은 최종 지시문 보기를 지원하지 않습니다." }, 502);
    if (upstream.status === 400) return json({ error: "엔진이 이 문구를 받아들이지 않았습니다.", issues: readIssues((payload as { issues?: unknown } | null)?.issues) }, 400);
    const preview = upstream.ok ? readPreview(payload) : null;
    return preview ? json(preview) : json({ error: "최종 지시문을 불러오지 못했습니다." }, 502);
  } catch (cause) { return failed(cause); }
}
