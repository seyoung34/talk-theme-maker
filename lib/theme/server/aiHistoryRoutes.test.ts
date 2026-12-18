import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ access: vi.fn(), find: vi.fn(), query: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("./aiEngineProxy", () => ({ requireAiPilotAccess: mocks.access, isValidJobId: () => true }));
vi.mock("@/lib/billing/generationCredits", () => ({ findGeneration: mocks.find }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ from: () => mocks.query }) }));
import { listAiHistory, detailAiHistory } from "./aiHistoryRoutes";
import { historyDto, historyThread } from "./aiGenerationHistory";
const row = { generation_job_id:"123", engine_job_id:"engine", concept:"사용자 문장", title_ko:null, summary_ko:null, thumbnail_path:"images/a.png", latest_revision:1, created_at:"2026-12-19T00:00:00Z", updated_at:"2026-12-19T00:00:00Z", cost_usd:10, internal_prompt:"secret", generation_jobs:{ status:"settled", cleanup_state:"deleted", error_code:"internal" } };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.access.mockResolvedValue({ ok:true, ownerRef:"owner" });
  for (const key of ["select","eq","order","limit","or"]) mocks.query[key] = vi.fn().mockReturnValue(mocks.query);
  mocks.query.then = vi.fn(resolve => resolve({ data:[row], error:null }));
  mocks.query.maybeSingle = vi.fn().mockResolvedValue({ data:row, error:null });
  mocks.find.mockResolvedValue({ id:"123", status:"settled", cleanup_state:"deleted" });
});
it("builds only public allowlist fields and removes deleted thumbnails", () => {
  expect(Object.keys(historyDto(row,row.generation_jobs)).sort()).toEqual(["jobId","engineJobId","status","cleanupState","concept","titleKo","summaryKo","thumbnailUrl","latestRevision","createdAt","updatedAt"].sort());
  expect(historyDto(row,row.generation_jobs).thumbnailUrl).toBeNull();
  expect(historyDto({ ...row, thumbnail_path:"../logs/prompt.txt" },{ status:"settled" }).thumbnailUrl).toBeNull();
  expect(historyThread([{ id:"1",at:row.created_at,kind:"user",text:"수정",internal_prompt:"secret" }])).toEqual([{ id:"1",at:row.created_at,kind:"user",text:"수정" }]);
});
it.each([listAiHistory, (r: Request) => detailAiHistory(r,{ params:Promise.resolve({ id:"engine" }) })])("requires authentication", async handler => {
  mocks.access.mockResolvedValue({ ok:false,response:new Response(null,{ status:401 }) });
  expect((await handler(new Request("https://app/api/ai/jobs"))).status).toBe(401);
  expect(mocks.query.select).not.toHaveBeenCalled();
});
it("lists only the owner and preserves deleted state without internal fields", async () => {
  const response = await listAiHistory(new Request("https://app/api/ai/jobs"));
  const body = await response.json();
  expect(mocks.query.eq).toHaveBeenCalledWith("user_id","owner");
  const selected = mocks.query.select.mock.calls[0][0] as string;
  expect(selected).not.toMatch(/\*|\bthread\b/);
  expect(selected).toContain("generation_jobs!inner(status,cleanup_state)");
  expect(body.items[0].cleanupState).toBe("deleted");
  expect(JSON.stringify(body)).not.toMatch(/cost_usd|internal_prompt|error_code|secret/);
});
it("does not read metadata for an unowned job", async () => {
  mocks.find.mockResolvedValue(null);
  expect((await detailAiHistory(new Request("https://app"),{ params:Promise.resolve({ id:"other" }) })).status).toBe(404);
  expect(mocks.find).toHaveBeenCalledWith("owner","other");
  expect(mocks.query.select).not.toHaveBeenCalled();
});
it("returns owned detail with a sanitized thread", async () => {
  const body = await (await detailAiHistory(new Request("https://app"),{ params:Promise.resolve({ id:"engine" }) })).json();
  expect(body.cleanupState).toBe("deleted");
  expect(body.thread).toEqual([]);
  expect(JSON.stringify(body)).not.toContain("secret");
});
