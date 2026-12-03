import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import * as proxy from "@/lib/theme/server/aiEngineProxy";
import * as route from "./route";
vi.mock("@/lib/theme/server/aiEngineProxy", () => ({ requireAiPilotAccess: vi.fn(), getEngineConfig: vi.fn(), isValidJobId: (id: string) => /^[\w-]+$/.test(id), buildEngineHeaders: () => ({}), engineNotConfiguredResponse: () => NextResponse.json({}, { status: 503 }) }));
const fetchMock = vi.fn();
beforeEach(() => {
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
it("has no runtime export and forwards 202 and exact client key", async () => {
  expect(route).not.toHaveProperty("runtime");
  fetchMock.mockResolvedValue(Response.json({ status: "queued" }, { status: 202 }));
  expect((await post({ idempotencyKey: "rev-client-key", unknown: true })).status).toBe(202);
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ idempotencyKey: "rev-client-key" });
});
it("returns 502 on connection failure", async () => {
  fetchMock.mockRejectedValue(new Error("offline"));
  expect((await post({ idempotencyKey: "rev-client-key" })).status).toBe(502);
});
