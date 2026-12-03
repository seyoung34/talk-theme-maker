import { afterEach, describe, expect, it, vi } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import {
  downloadAiJobResult,
  loadFixtureEngineResult,
  mapStepNameToKoreanLabel,
  mapStepNameToPhase,
  summarizeJobProgress,
} from "./client";

describe("engineResult client", () => {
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
