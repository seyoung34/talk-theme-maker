import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import * as proxy from "@/lib/theme/server/aiEngineProxy";
import * as route from "./route";
const billing = vi.hoisted(() => ({ revisionEngineKey: (parent: string, revision: string) => `${parent}:${revision}`, revisionLocalId: (parent: string, key: string) => key.replace(`${parent}:`, ""), findGeneration: vi.fn(), reserveGeneration: vi.fn(), attachGeneration: vi.fn(), refundGeneration: vi.fn(), reconcileGeneration: vi.fn(), beginGenerationDispatch: vi.fn(), generationError: vi.fn() }));
vi.mock("@/lib/billing/generationCredits", () => billing);
vi.mock("@/lib/theme/server/aiEngineProxy", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/theme/server/aiEngineProxy")>(), requireAiPilotAccess: vi.fn(), getEngineConfig: vi.fn() }));
const adminCheck = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/auth", () => ({ isAdminUser: adminCheck }));
const fetchMock = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  adminCheck.mockResolvedValue(true);
  billing.findGeneration.mockResolvedValue({ id: "parent" });
  billing.reserveGeneration.mockResolvedValue({ id: "db-revision", status: "reserved", credit_cost: 1 });
  vi.mocked(proxy.requireAiPilotAccess).mockResolvedValue({ ok: true, ownerRef: "test" });
  vi.mocked(proxy.getEngineConfig).mockReturnValue({ baseUrl: "http://engine.invalid", token: null, host: null });
  vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset();
});
afterEach(() => vi.unstubAllGlobals());
const post = (body: unknown, id = "job-1") => route.POST(new Request("http://local.invalid", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
it("rejects permission before upstream", async () => {
  vi.mocked(proxy.requireAiPilotAccess).mockResolvedValue({ ok: false, response: NextResponse.json({}, { status: 403 }) });
  expect((await post({})).status).toBe(403); expect(fetchMock).not.toHaveBeenCalled();
});
it("rejects missing engine", async () => {
  vi.mocked(proxy.getEngineConfig).mockReturnValue({ baseUrl: null, token: null, host: null });
  expect((await post({})).status).toBe(503);
});
it("rejects bad id and missing key without generating a key", async () => {
  expect((await post({}, "../bad")).status).toBe(400);
  expect((await post({ instruction: "바꿔줘" })).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});
it("has no runtime export and forwards 202 with the reserved key", async () => {
  expect(route).not.toHaveProperty("runtime");
  fetchMock.mockResolvedValue(Response.json({ status: "queued", revision: { id: "revision-1" } }, { status: 202 }));
  expect((await post({ idempotencyKey: "rev-client-key", unknown: true })).status).toBe(202);
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ idempotencyKey: "db-revision" });
  expect(billing.attachGeneration).toHaveBeenCalledWith(expect.anything(), "job-1:revision-1");
});
it("checks database ownership before contacting the engine", async () => {
  billing.findGeneration.mockResolvedValue(null);
  expect((await post({ idempotencyKey: "rev-client-key" })).status).toBe(404);
  expect(fetchMock).not.toHaveBeenCalled();
});
it("never reserves for dryRun", async () => {
  fetchMock.mockResolvedValue(Response.json({ status: "ready" }));
  expect((await post({ dryRun: true })).status).toBe(200);
  expect(billing.reserveGeneration).not.toHaveBeenCalled();
});
it("returns 502 on connection failure", async () => {
  fetchMock.mockRejectedValue(new Error("offline"));
  expect((await post({ idempotencyKey: "rev-client-key" })).status).toBe(502);
});
it.each(["running", "settled"])("returns an attached %s revision without rePOST or refund", async (status) => {
  billing.reserveGeneration.mockResolvedValue({ id: "db-revision", status, engine_job_id: "existing-revision", created_at: "2026-12-01T00:00:00Z" });
  const response = await post({ idempotencyKey: "rev-client-key" });
  expect(response.status).toBe(202);
  expect(await response.json()).toMatchObject({ status: "queued", revision: { id: "existing-revision", state: status === "settled" ? "succeeded" : "running" } });
  expect(fetchMock).not.toHaveBeenCalled();
  expect(billing.refundGeneration).not.toHaveBeenCalled();
  expect(billing.beginGenerationDispatch).not.toHaveBeenCalled();
});

it("refunds immediately with AI_INTAKE_PAUSED when the engine intake is paused", async () => {
  fetchMock.mockResolvedValue(Response.json({ errorCode: "intake_paused" }, { status: 503 }));
  const response = await post({ idempotencyKey: "rev-client-key" });
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ code: "AI_INTAKE_PAUSED" });
  expect(billing.refundGeneration).toHaveBeenCalledWith(expect.objectContaining({ id: "db-revision" }), "intake_paused");
  expect(billing.reconcileGeneration).not.toHaveBeenCalled();
});
it("keeps reconciling other 503 responses", async () => {
  fetchMock.mockResolvedValue(new Response("upstream unavailable", { status: 503 }));
  expect((await post({ idempotencyKey: "rev-client-key" })).status).toBe(503);
  expect(billing.reconcileGeneration).toHaveBeenCalled();
  expect(billing.refundGeneration).not.toHaveBeenCalled();
});

it.each(["ready", "confirm", "unsupported", "nothing", "busy"])("records normal nonqueued %s refunds", async status => {
  fetchMock.mockResolvedValue(Response.json({ status }));
  expect((await post({ idempotencyKey: "rev-normal" })).status).toBe(200);
  expect(billing.refundGeneration).toHaveBeenCalledWith(expect.anything(), `revision_not_queued:${status}`);
  expect(billing.reconcileGeneration).not.toHaveBeenCalled();
});


it("finishes confirmed dispatch and attaches after the client disconnects", async () => {
 const controller = new AbortController();
 fetchMock.mockImplementation(async (_url, init) => {
   controller.abort();
   expect(init.signal.aborted).toBe(false);
   return Response.json({ status: "queued", revision: { id: "survived" } }, { status: 202 });
 });
 const response = await route.POST(new Request("http://local.invalid", { method: "POST", signal: controller.signal, body: JSON.stringify({ idempotencyKey: "rev-disconnect" }) }), { params: Promise.resolve({ id: "job-1" }) });
 expect(response.status).toBe(202);
 expect(billing.attachGeneration).toHaveBeenCalledWith(expect.anything(), "job-1:survived");
});

it("returns the reserved charge so the UI never guesses billing from config", async () => {
 fetchMock.mockResolvedValue(Response.json({ status: "queued", revision: { id: "charged" } }, { status: 202 }));
 const response = await post({ idempotencyKey: "rev-charge" });
 expect(await response.json()).toMatchObject({ chargedCredits: 1 });
});

it("forwards a selected base and recovers missing bases without project-wide 404", async () => {
 fetchMock.mockResolvedValue(Response.json({errorCode:"NOT_FOUND",reason:"base_revision_not_found"},{status:404}));
 const response = await post({idempotencyKey:"revision-base-1",baseManifestRevision:3});
 expect(response.status).toBe(409);
 expect(await response.json()).toMatchObject({code:"BASE_REVISION_NOT_FOUND"});
 expect(JSON.parse(fetchMock.mock.calls[0][1].body).baseManifestRevision).toBe(3);
 expect(billing.refundGeneration).toHaveBeenCalledWith(expect.anything(),"base_revision_not_found");
});
it("rejects excessive preview calls before engine I/O", async () => {
 vi.mocked(proxy.requireAiPilotAccess).mockResolvedValue({ok:true,ownerRef:"rate-route-test"});
 fetchMock.mockImplementation(()=>Promise.resolve(Response.json({status:"ready"})));
 for(let i=0;i<10;i++) expect((await post({dryRun:true})).status).toBe(200);
 expect((await post({dryRun:true})).status).toBe(429);
 expect(fetchMock).toHaveBeenCalledTimes(10);
});

it.each([true, false])("blocks non-admin revision dryRun=%s before billing or engine access", async dryRun => {
  adminCheck.mockResolvedValue(false);
  const response = await post({ dryRun, instruction: "수정", idempotencyKey: "blocked-key" });
  expect(response.status).toBe(403);
  expect(await response.json()).toMatchObject({ code: "ai_revision_admin_only" });
  expect(adminCheck).toHaveBeenCalledWith("test");
  expect(billing.findGeneration).not.toHaveBeenCalled();
  expect(billing.reserveGeneration).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});
