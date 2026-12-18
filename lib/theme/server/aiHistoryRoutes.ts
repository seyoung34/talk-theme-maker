import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireAiPilotAccess, isValidJobId } from "./aiEngineProxy";
import { findGeneration } from "@/lib/billing/generationCredits";
import { historyDto, historyThread, type HistoryRow } from "./aiGenerationHistory";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
export async function listAiHistory(request: Request) {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;
  if (access.ownerRef === "dev-preview") return json({ error: "로그인이 필요합니다." },401);
  const cursor = new URL(request.url).searchParams.get("cursor");
  let before: { at: string; id: string } | undefined;
  if (cursor) {
    try {
      before = JSON.parse(atob(cursor));
      if (!before || !/^\d{4}-\d\d-\d\dT[\d:.+Z-]+$/.test(before.at) || !/^[a-f0-9-]{36}$/.test(before.id)) throw new Error();
    } catch { return json({ error: "페이지 정보가 올바르지 않습니다." },400); }
  }
  try {
    let query = createAdminClient().from("ai_generation_history").select("generation_job_id,engine_job_id,concept,title_ko,summary_ko,thumbnail_path,latest_revision,created_at,updated_at,generation_jobs!inner(status,cleanup_state)").eq("user_id",access.ownerRef).order("created_at",{ ascending:false }).order("generation_job_id",{ ascending:false }).limit(21);
    if (before) query = query.or(`created_at.lt.${before.at},and(created_at.eq.${before.at},generation_job_id.lt.${before.id})`);
    const { data, error } = await query;
    if (error) throw error;
    const rows = (data ?? []) as unknown as (HistoryRow & { generation_jobs: { status: string; cleanup_state: string } })[];
    const page = rows.slice(0,20);
    const last = page.at(-1);
    return json({ items: page.map(r => historyDto(r,r.generation_jobs)), nextCursor: rows.length > 20 && last ? btoa(JSON.stringify({ at:last.created_at,id:last.generation_job_id })) : null });
  } catch { return json({ error: "생성 이력을 불러오지 못했습니다." },503); }
}
export async function detailAiHistory(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;
  if (access.ownerRef === "dev-preview") return json({ error: "로그인이 필요합니다." },401);
  const { id } = await params;
  if (!isValidJobId(id)) return json({ error: "작업 ID가 올바르지 않습니다." },400);
  try {
    const job = await findGeneration(access.ownerRef,id);
    if (!job) return json({ error: "작업을 찾을 수 없습니다." },404);
    const { data, error } = await createAdminClient().from("ai_generation_history").select("*").eq("generation_job_id",job.id).eq("user_id",access.ownerRef).maybeSingle();
    if (error) throw error;
    if (!data) return json({ error: "저장된 생성 이력이 없습니다." },404);
    return json({ ...historyDto(data as HistoryRow,job), thread: historyThread(data.thread) });
  } catch { return json({ error: "생성 이력을 불러오지 못했습니다." },503); }
}
