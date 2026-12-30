import { afterEach, describe, expect, it, vi } from "vitest";
import * as assetCache from "@/lib/theme/engineResult/assetCache";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import {
  getAiJobStatus,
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
  it("downloads each referenced SHA once and maps every path", async () => {
    const raw = structuredClone(fixture);
    for (const asset of raw.assets) asset.sha256 = raw.assets[0].sha256;
    const fetcher = vi.fn(async (input: RequestInfo | URL) => String(input).endsWith("/manifest") ? Response.json(raw) : new Response("asset"));
    vi.stubGlobal("fetch", fetcher);
    const result = await downloadAiJobResult("job");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result.files.size).toBeGreaterThan(1);
    expect(new Set(result.files.values()).size).toBe(1);
  });
  it("aborts active asset requests", async () => {
    const controller = new AbortController();
    const fetcher = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/manifest")) return Promise.resolve(Response.json(fixture));
      controller.abort();
      return Promise.reject(init?.signal?.reason);
    });
    vi.stubGlobal("fetch", fetcher);
    await expect(downloadAiJobResult("job", { signal: controller.signal })).rejects.toBeDefined();
    expect(fetcher.mock.calls[1][1]?.signal).toBe(controller.signal);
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

  it("versions file URLs by sha256 so the private browser cache can be reused", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => String(input).endsWith("/manifest") ? Response.json(fixture) : new Response("asset"));
    vi.stubGlobal("fetch", fetcher);
    await downloadAiJobResult("job");
    const fileCalls = fetcher.mock.calls.filter(([input]) => String(input).includes("/files/"));
    expect(fileCalls.length).toBeGreaterThan(0);
    for (const [input, init] of fileCalls) {
      expect(String(input)).toMatch(/\?v=[0-9a-f]+$/);
      expect(init?.cache).toBeUndefined();
    }
  });

  it("limits concurrent asset requests to four", async () => {
    let active = 0;
    let maximum = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/manifest")) return Response.json(fixture);
      maximum = Math.max(maximum, ++active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return new Response("asset");
    }));
    const result = await downloadAiJobResult("job");
    expect(result.files.size).toBeGreaterThan(4);
    expect(maximum).toBe(4);
  });

  it.each([true, false])("retries 504 responses up to twice (eventual success: %s)", async (success) => {
    const counts = new Map<string, number>();
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/manifest")) return Response.json(fixture);
      const count = (counts.get(url) ?? 0) + 1;
      counts.set(url, count);
      return success && count === 3 ? new Response("asset") : Response.json({}, { status: 504 });
    }));
    // 재시도 백오프(200ms, 400ms)를 실시간으로 기다리지 않도록 가짜 타이머로 진행한다.
    vi.useFakeTimers();
    try {
      if (success) {
        const assertion = expect(downloadAiJobResult("job")).resolves.toBeDefined();
        await vi.runAllTimersAsync();
        await assertion;
        expect([...counts.values()].every((count) => count === 3)).toBe(true);
      } else {
        const assertion = expect(downloadAiJobResult("job")).rejects.toMatchObject({ status: 504 });
        await vi.runAllTimersAsync();
        await assertion;
        expect(Math.max(...counts.values())).toBe(3);
      }
    } finally {
      vi.useRealTimers();
    }
  }, 30000);

  it("does not retry permanent HTTP errors", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => String(input).endsWith("/manifest")
      ? Response.json(fixture) : Response.json({}, { status: 404 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(downloadAiJobResult("job")).rejects.toMatchObject({ status: 404 });
    expect(fetcher).toHaveBeenCalledTimes(5);
  });
});

describe("incremental preview client", () => {
  afterEach(() => vi.unstubAllGlobals());
  const sha = (n: number) => n.toString(16).padStart(64, "0");

  it("requests progress only when asked", async () => {
    const fetcher = vi.fn(async (_url: string) => Response.json({ id: "j", status: "running", done: false, steps: [], issues: [] }));
    vi.stubGlobal("fetch", fetcher);
    const { getAiJobStatus } = await import("./client");
    await getAiJobStatus("j");
    await getAiJobStatus("j", { progress: true });
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/api/ai/jobs/j", "/api/ai/jobs/j?progress=1"]);
  });

  it("fetches only uncached shas once, bounded, and fills the cache", async () => {
    let active = 0, peak = 0;
    const fetcher = vi.fn(async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 5)); active--; return new Response("img"); });
    vi.stubGlobal("fetch", fetcher);
    const { fetchReadyAssets } = await import("./client");
    const cache = new Map<string, Blob>([[sha(1), new Blob(["old"])]]);
    const ready = Array.from({ length: 12 }, (_, i) => ({ assetPath: `kit/${i % 10}.png`, sha256: sha(i % 10) }));
    const fetched = await fetchReadyAssets("job", ready, cache);
    expect(fetched).toHaveLength(9);
    expect(fetcher).toHaveBeenCalledTimes(9);
    expect(peak).toBeLessThanOrEqual(6);
    expect(await fetchReadyAssets("job", ready, cache)).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(9);
  });

  it("retries transient errors and aborts without caching", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 503 })).mockResolvedValue(new Response("img"));
    vi.stubGlobal("fetch", fetcher);
    const { fetchReadyAssets } = await import("./client");
    const cache = new Map<string, Blob>();
    await fetchReadyAssets("job", [{ assetPath: "a.png", sha256: sha(1) }], cache);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(cache.has(sha(1))).toBe(true);
    const controller = new AbortController();
    controller.abort(new Error("stop"));
    const other = new Map<string, Blob>();
    await expect(fetchReadyAssets("job", [{ assetPath: "b.png", sha256: sha(2) }], other, controller.signal)).rejects.toThrow("stop");
    expect(other.size).toBe(0);
  });
});

it.each([{}, { snapshotReady: true, errorCode: "SAFETY_BLOCKED" }, { snapshotReady: "yes", errorCode: 7 }])("reads optional status signals safely: %j", async (extensions) => {
  const raw = { id: "j", status: "running", done: false, steps: [], issues: [], ...extensions };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(raw)));
  const job = await getAiJobStatus("j");
  expect(job.done).toBe(false);
  expect(job.snapshotReady).toBe(typeof extensions.snapshotReady === "boolean" ? extensions.snapshotReady : undefined);
  expect(job.errorCode).toBe(typeof extensions.errorCode === "string" ? extensions.errorCode : undefined);
  vi.unstubAllGlobals();
});

it("sends a selected engine style in create form data", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ jobId: "j", created: true }));
  vi.stubGlobal("fetch", fetcher);
  const { createAiJob } = await import("./client");
  await createAiJob({ concept: "cat", styleTemplateId: "pixel-art" });
  expect((fetcher.mock.calls[0][1].body as FormData).get("styleTemplateId")).toBe("pixel-art");
  vi.unstubAllGlobals();
});

describe("downloadAiJobResult for another user's result", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("reads through the given base URL only, without any browser cache", async () => {
    const open = vi.spyOn(assetCache, "openAiAssetCache");
    const fetcher = vi.fn<typeof fetch>(async (input) => String(input).endsWith("/manifest") ? Response.json(fixture) : new Response("asset"));
    vi.stubGlobal("fetch", fetcher);
    await downloadAiJobResult("row", { baseUrl: "/api/admin/ai/jobs", cache: false, proxyOnly: true });
    expect(open).not.toHaveBeenCalled();
    expect(fetcher.mock.calls.length).toBeGreaterThan(1);
    for (const [url, init] of fetcher.mock.calls) {
      expect(String(url)).toMatch(/^\/api\/admin\/ai\/jobs\/row\//);
      expect(init?.cache).toBe("no-store");
    }
  });
});
