import { afterEach, describe, expect, it, vi } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import {
  downloadAiJobResult,
  loadFixtureEngineResult,
  mapStepNameToKoreanLabel,
  mapStepNameToPhase,
  summarizeJobProgress,
  requestAiRevision,
} from "./client";

describe("engineResult client", () => {
  it.each(["awaiting-approval", "approved", "succeeded"])("summarizes completed %s jobs", (status) => {
    expect(summarizeJobProgress({ id: "j", status, done: true, steps: [{ name: "composition", status: "running" }], issues: [] }))
      .toEqual({ phase: "compose", text: "생성 완료 · 결과 불러오는 중" });
  });
  it("summarizes gaps between running steps", () => {
    expect(summarizeJobProgress({ id: "j", status: "running", done: false, steps: [{ name: "planning", status: "succeeded" }], issues: [] }))
      .toEqual({ phase: "plan", text: "다음 작업을 준비하고 있어요" });
  });
  it("reuses SHA blobs and parses changed slots", async () => {
    const raw = structuredClone(fixture);
    const blob = new Blob(["cached"]);
    const reuse = new Map(raw.assets.map((asset) => [asset.sha256, blob]));
    const fetcher = vi.fn().mockResolvedValue(Response.json({ ...raw, changedSince: 1, changedSlotIds: [] }));
    vi.stubGlobal("fetch", fetcher);
    const result = await downloadAiJobResult("job", { since: 1, reuse });
    expect(result.changes).toEqual({ since: 1, slotIds: [] });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect([...result.files.values()].every((file) => file === blob)).toBe(true);
  });
  it.each([200, 202])("accepts revision response %i", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ status: "nothing", preserved: [] }, { status })));
    expect((await requestAiRevision("job", { idempotencyKey: "rev-test-key" })).response.status).toBe("nothing");
  });
  it("rejects unknown revision statuses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ status: "other" })));
    await expect(requestAiRevision("job", {})).rejects.toThrow("형식");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("maps engine step names to Korean phases and labels", () => {
    expect(mapStepNameToPhase("planning")).toBe("plan");
    expect(mapStepNameToPhase("mascot-1")).toBe("character");
    expect(mapStepNameToPhase("kit-1")).toBe("kit");
    expect(mapStepNameToPhase("composition")).toBe("compose");

    expect(mapStepNameToKoreanLabel("planning")).toBe("계획");
    expect(mapStepNameToKoreanLabel("mascot-2")).toBe("캐릭터 v2");
    expect(mapStepNameToKoreanLabel("kit-1")).toBe("키트 v1");

    expect(
      summarizeJobProgress({
        id: "j1",
        status: "running",
        done: false,
        steps: [{ name: "mascot-1", status: "running" }],
        issues: [],
      }),
    ).toEqual({ phase: "character", text: "캐릭터 v1 진행 중" });
  });

  it("loads the built-in fixture manifest and asset blobs", () => {
    const result = loadFixtureEngineResult();
    expect(result.manifest.jobId).toBe(fixture.jobId);
    expect(result.files.size).toBeGreaterThan(0);
  });

  it("downloads manifest and referenced asset blobs from the proxy API", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/ai/jobs/job-abc/manifest") {
        return new Response(JSON.stringify(fixture), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "Content-Type": "image/png" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const downloaded = await downloadAiJobResult("job-abc");
    expect(downloaded.manifest.jobId).toBe(fixture.jobId);
    expect(downloaded.files.size).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledWith("/api/ai/jobs/job-abc/manifest", { cache: "no-store" });
  });
});
