import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ results: [] as unknown[], lt: vi.fn(), is: vi.fn(), fetchEngine: vi.fn(), refundGeneration: vi.fn(), settleGenerationStatus: vi.fn(), settleRevisionGeneration: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ from: () => {
  const query = {
    select: () => query, update: () => query, in: () => query,
    lt: (...args: unknown[]) => { mocks.lt(...args); return query; },
    is: (...args: unknown[]) => { mocks.is(...args); return query; },
    order: () => query, limit: () => query, eq: () => query,
    single: () => Promise.resolve(mocks.results.shift()),
    maybeSingle: () => Promise.resolve(mocks.results.shift()),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(mocks.results.shift()).then(resolve),
  };
  return query;
} }) }));
vi.mock("@/lib/billing/generationCredits", () => ({ revisionEngineKey: (p: string, r: string) => `${p}:${r}`, refundGeneration: mocks.refundGeneration, settleGenerationStatus: mocks.settleGenerationStatus, settleRevisionGeneration: mocks.settleRevisionGeneration }));
vi.mock("@/lib/theme/server/aiEngineProxy", () => ({
  fetchEngine: mocks.fetchEngine, getEngineConfig: () => ({ baseUrl: "http://engine.invalid" }),
  getEngineHeaders: vi.fn().mockResolvedValue({}), readEngineJson: (response: Response) => response.json(),
}));
import { sweepGenerations } from "./generationSweep";
beforeEach(() => { vi.clearAllMocks(); mocks.results.length = 0; });
it("settles a stale running job after checking engine status", async () => {
  const job = { id: "j", user_id: "u", kind: "generate", status: "running", engine_job_id: "engine-j" };
  mocks.results.push({ data: [job], error: null }, { error: null });
  mocks.fetchEngine.mockResolvedValue(Response.json({ done: true, status: "succeeded" }));
  expect(await sweepGenerations()).toEqual({ scanned: 1, failures: 0 });
  expect(mocks.settleGenerationStatus).toHaveBeenCalledWith(job, { done: true, status: "succeeded" });
});
it("does not refund a reservation when dispatch won the transition", async () => {
  mocks.results.push({ data: [{ id: "j", status: "reserved" }], error: null }, { data: null, error: null });
  await sweepGenerations();
  expect(mocks.refundGeneration).not.toHaveBeenCalled();
  expect(mocks.fetchEngine).not.toHaveBeenCalled();
});
it("keeps ambiguous submissions during grace without rotating their age", async () => {
  mocks.results.push({ data: [{ id: "j", status: "reconciling", engine_job_id: null }], error: null }, { data: null, error: null });
  expect(await sweepGenerations()).toEqual({ scanned: 1, failures: 0 });
  expect(mocks.refundGeneration).not.toHaveBeenCalled();
  expect(mocks.results).toHaveLength(0);
});
it("refunds an expired unknown dispatch and releases capacity without a 503", async () => {
  const job = { id: "j", status: "reconciling", engine_job_id: null };
  mocks.results.push({ data: [job], error: null }, { data: { id: "j" }, error: null });
  expect(await sweepGenerations()).toEqual({ scanned: 1, failures: 0 });
  expect(mocks.refundGeneration).toHaveBeenCalledWith(job, "dispatch_timeout_refund");
  expect(mocks.is).toHaveBeenCalledWith("engine_job_id", null);
  const cutoff = Date.parse(mocks.lt.mock.calls[1][1]);
  expect(Math.abs(Date.now() - cutoff - 15 * 60_000)).toBeLessThan(1000);
  expect(mocks.fetchEngine).not.toHaveBeenCalled();
});

it("matches parent-scoped revision keys against engine-local IDs", async () => {
  const job = { id: "r", user_id: "u", parent_job_id: "p", kind: "revision", status: "running", engine_job_id: "engine-p:rev-1" };
  mocks.results.push({ data: [job], error: null }, { error: null }, { data: { engine_job_id: "engine-p" }, error: null });
  mocks.fetchEngine.mockResolvedValue(Response.json({ revisions: [{ id: "rev-1", state: "partial" }] }));
  expect(await sweepGenerations()).toEqual({ scanned: 1, failures: 0 });
  expect(mocks.settleRevisionGeneration).toHaveBeenCalledWith(job, { id: "rev-1", state: "partial" });
});

it.each(["succeeded", "partial", "queued", "running"])("does not refund a possibly matching unattached %s revision", async state => {
 const job = {id:"r",user_id:"u",parent_job_id:"p",kind:"revision",status:"reconciling",engine_job_id:null,created_at:"2026-12-19T01:00:00Z"};
 mocks.results.push({data:[job]}, {data:{engine_job_id:"engine-p"}});
 mocks.fetchEngine.mockResolvedValue(Response.json({revisions:[{state,createdAt:"2026-12-19T01:01:00Z"}]}));
 expect(await sweepGenerations()).toEqual({scanned:1,failures:0});
 expect(mocks.refundGeneration).not.toHaveBeenCalled();
 expect(mocks.is).not.toHaveBeenCalled();
});
it("uses three minutes for absent revisions but fifteen for initial generation", async () => {
 const job={id:"r",user_id:"u",parent_job_id:"p",kind:"revision",status:"reconciling",engine_job_id:null,created_at:"2026-12-19T01:00:00Z"};
 mocks.results.push({data:[job]}, {data:{engine_job_id:"engine-p"}}, {data:{id:"r"}});
 mocks.fetchEngine.mockResolvedValue(Response.json({revisions:[{state:"succeeded",createdAt:"2026-12-18T00:00:00Z"}]}));
 await sweepGenerations();
 expect(mocks.refundGeneration).toHaveBeenCalledWith(job,"dispatch_timeout_refund");
 expect(Math.abs(Date.now()-Date.parse(mocks.lt.mock.calls[1][1])-3*60000)).toBeLessThan(1000);
});
