// @vitest-environment happy-dom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deriveAiJobProgress, useAiJob } from "./useAiJob";

function makeMinimalZipBlob(): Promise<Blob> {
  // Use loadFixtureEngineResult or mock downloadAiJobResult?
  // Here we mock fetch for /api/ai/config, /api/ai/jobs, /api/ai/jobs/:id
  // and spy on downloadAiJobResult or return a real zip.
  return Promise.resolve(new Blob([]));
}

it("loads billing for the active job instead of the previously restored project", async () => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith("/api/ai/config")) return Response.json({ engineConfigured: true, engineHost: null, billing: null });
    return Response.json({ id: "new-job", status: "running", done: false, steps: [], issues: [] });
  });
  vi.stubGlobal("fetch", fetchMock);
  const old = { schema: 1 as const, jobId: "old-job", appliedRevision: 1, baseline: {}, appliedAt: "" };
  const hook = renderHook(() => useAiJob({ restoredProject: old, panelOpen: false }));
  try {
    act(() => hook.result.current.resume({ jobId: "new-job", concept: "test" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url) === "/api/ai/config?jobId=new-job")).toBe(true));
  } finally {
    hook.unmount();
    vi.unstubAllGlobals();
  }
});

vi.mock("@/lib/theme/engineResult/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/theme/engineResult/client")>();
  return {
    ...actual,
    downloadAiJobResult: vi.fn(),
    requestAiRevision: vi.fn(),
    getAiJobStatus: actual.getAiJobStatus,
  };
});

it("ignores a replaced restore session and aborts the current one on unmount", async () => {
  const { loadFixtureEngineResult } = await import("@/lib/theme/engineResult/client");
  const { result, unmount } = renderHook(() => useAiJob({ enabled: false }));
  const { beginRestore } = result.current;
  let first!: ReturnType<typeof beginRestore>;
  let second!: ReturnType<typeof beginRestore>;
  act(() => {
    first = beginRestore("first", vi.fn());
    second = beginRestore("second", vi.fn());
    first.done(loadFixtureEngineResult());
  });
  expect(first.signal.aborted).toBe(true);
  expect(second.signal.aborted).toBe(false);
  expect(result.current.restore?.jobId).toBe("second");
  expect(result.current.staged).toBeNull();
  unmount();
  expect(second.signal.aborted).toBe(true);
});

describe("deriveAiJobProgress", () => {
  const base = {
    submitting: false,
    downloading: false,
    pollingJobId: null,
    jobStatus: null,
    error: null,
    cancelled: false,
    staged: null,
    applied: false,
    hasUnreadReady: false,
  };

  it.each(["awaiting-approval", "approved", "succeeded", "running"])("uses shared summary for %s", (status) => {
    expect(deriveAiJobProgress({ ...base, pollingJobId: "j", jobStatus: { id: "j", status, done: status !== "running", steps: [], issues: [] } }))
      .toMatchObject({ state: "running", busy: true, text: status === "running" ? "다음 작업을 준비하고 있어요" : "생성 완료 · 결과 불러오는 중" });
  });
  it("maps submitting, queued, running, downloading, ready, failed, cancelled, idle", () => {
    expect(deriveAiJobProgress({ ...base, submitting: true })).toEqual({
      state: "submitting",
      text: "요청 보내는 중",
      busy: true,
      hasUnreadReady: false,
    });

    expect(deriveAiJobProgress({ ...base, pollingJobId: "j1" })).toEqual({
      state: "queued",
      text: "생성 대기 중",
      busy: true,
      hasUnreadReady: false,
    });

    expect(
      deriveAiJobProgress({
        ...base,
        pollingJobId: "j1",
        jobStatus: { id: "j1", status: "running", done: false, steps: [{ name: "mascot-1", status: "running" }], issues: [] },
      }),
    ).toEqual({
      state: "running",
      text: "캐릭터 v1 진행 중",
      busy: true,
      hasUnreadReady: false,
    });

    expect(deriveAiJobProgress({ ...base, downloading: true })).toEqual({
      state: "downloading",
      text: "결과 파일 다운로드 중",
      busy: true,
      hasUnreadReady: false,
    });

    expect(
      deriveAiJobProgress({
        ...base,
        staged: { source: "fixture", jobId: "f1", title: "t", manifest: {} as never, files: new Map() },
        hasUnreadReady: true,
      }),
    ).toEqual({
      state: "ready",
      text: "결과 준비됨",
      busy: false,
      hasUnreadReady: true,
    });

    expect(deriveAiJobProgress({ ...base, error: "boom" })).toEqual({
      state: "failed",
      text: "생성 실패",
      busy: false,
      hasUnreadReady: false,
    });

    expect(deriveAiJobProgress({ ...base, cancelled: true })).toEqual({
      state: "cancelled",
      text: "",
      busy: false,
      hasUnreadReady: false,
    });

    expect(deriveAiJobProgress(base)).toEqual({
      state: "idle",
      text: "",
      busy: false,
      hasUnreadReady: false,
    });
  });
});

describe("revision lifecycle", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); window.sessionStorage.clear(); });
  it("uses a fresh confirmation key and retains the key on network retry", async () => {
    const client = await import("@/lib/theme/engineResult/client");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ engineConfigured: true, engineHost: null })));
    const request = vi.mocked(client.requestAiRevision);
    request.mockResolvedValueOnce({ httpStatus: 200, response: { status: "confirm", reason: "ambiguous", options: ["character"], suggested: ["character"], preserved: [], unsupported: [], wording: {} } });
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    await act(async () => { await result.current.submitRevision({ jobId: "job", instruction: "통통하게" }, { appliedRevision: 1 }); });
    expect(result.current.revisionPhase.phase).toBe("confirm");
    const firstKey = request.mock.calls[0][1].idempotencyKey;
    request.mockRejectedValueOnce(new Error("offline"));
    await act(async () => { await result.current.confirmRevision(["character"]); });
    const confirmedKey = request.mock.calls[1][1].idempotencyKey;
    expect(confirmedKey).not.toBe(firstKey);
    request.mockResolvedValueOnce({ httpStatus: 200, response: { status: "nothing", preserved: [] } });
    await act(async () => { await result.current.retryRevision(); });
    expect(request.mock.calls[2][1].idempotencyKey).toBe(confirmedKey);
  });
  it("reuses staged blobs by SHA when resuming a revision", async () => {
    const client = await import("@/lib/theme/engineResult/client");
    const fixture = client.loadFixtureEngineResult();
    const revision = { id: "rev-1", state: "succeeded", targets: ["character"], preserved: [], createdAt: "2026-12-04T00:00:00Z", imageCalls: 1, failures: [], noticesKo: [], baseManifestRevision: 1, links: { manifest: "/manifest" } };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ revisions: [revision] })));
    vi.mocked(client.downloadAiJobResult).mockResolvedValue({ ...fixture, changes: { since: 1, slotIds: [] } });
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    act(() => result.current.loadFixture());
    act(() => result.current.resumeRevision(fixture.manifest.jobId, "rev-1", 1));
    await waitFor(() => expect(result.current.revisionPhase.phase).toBe("staged"));
    const opts = vi.mocked(client.downloadAiJobResult).mock.calls[0][1]!;
    const asset = fixture.manifest.assets.find(item => fixture.files.has(item.path))!;
    const sameShaBlobs = fixture.manifest.assets.filter(item => item.sha256 === asset.sha256).map(item => result.current.staged?.files.get(item.path));
    expect(sameShaBlobs).toContain(opts.reuse?.get(asset.sha256));
  });
  it("aborts a revision download when cancelled", async () => {
    const client = await import("@/lib/theme/engineResult/client");
    const revision = { id: "rev-1", state: "succeeded", targets: [], preserved: [], createdAt: "2026-12-04T00:00:00Z", imageCalls: 1, failures: [], noticesKo: [], baseManifestRevision: 1, links: { manifest: "/manifest" } };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ revisions: [revision] })));
    vi.mocked(client.downloadAiJobResult).mockImplementation((_job, options) => new Promise((_resolve, reject) => options?.signal?.addEventListener("abort", () => reject(options.signal?.reason))));
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    act(() => result.current.resumeRevision("job", "rev-1", 1));
    await waitFor(() => expect(result.current.revisionPhase.phase).toBe("downloading"));
    const signal = vi.mocked(client.downloadAiJobResult).mock.calls[0][1]!.signal!;
    act(() => result.current.clearRevision());
    expect(signal.aborted).toBe(true);
    expect(result.current.revisionPhase.phase).toBe("idle");
  });
  it.each(["succeeded", "partial", "failed"] as const)("resumes revision to %s", async (state) => {
    const client = await import("@/lib/theme/engineResult/client");
    const revision = { id: "rev-1", state, targets: ["character"], preserved: [], createdAt: "2026-12-04T00:00:00Z", imageCalls: 1, failures: [{ kind: "character", whatKo: "실패 안내" }], noticesKo: [], baseManifestRevision: 1, links: { manifest: "/manifest" } };
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(Response.json({ revisions: [revision] }))));
    const fixture = client.loadFixtureEngineResult();
    vi.mocked(client.downloadAiJobResult).mockResolvedValue({ ...fixture, changes: { since: 1, slotIds: [] } });
    const { result } = renderHook(() => useAiJob({ enabled: false }));
    act(() => result.current.resumeRevision(`job-${state}`, "rev-1", 1));
    await waitFor(() => expect(result.current.revisionPhase.phase).toBe(state === "failed" ? "failed" : "staged"));
    if (state !== "failed") expect(client.downloadAiJobResult).toHaveBeenCalledWith(`job-${state}`, { since: 1, reuse: new Map(), signal: expect.any(AbortSignal) });
  });
});

describe("useAiJob", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/ai/config") {
          return new Response(JSON.stringify({ engineConfigured: true, engineHost: "engine.local" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ error: "not mocked" }), { status: 500 });
      }),
    );
  });

  afterEach(() => {
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("defers restoring applied files until the panel opens", async () => {
    const client = await import("@/lib/theme/engineResult/client");
    const saved = { schema: 1 as const, jobId: "saved-job", prompt: "test", appliedRevision: 1, baseline: {}, appliedAt: "2026-12-01T00:00:00Z" };
    vi.mocked(client.downloadAiJobResult).mockResolvedValue({ manifest: { jobId: saved.jobId, plan: {} }, files: new Map(), changes: null } as never);
    const { result, rerender } = renderHook(({ panelOpen }) => useAiJob({ restoredProject: saved, panelOpen }), { initialProps: { panelOpen: false } });
    expect(client.downloadAiJobResult).not.toHaveBeenCalled();
    expect(result.current.lastJobId).toBe(saved.jobId);
    rerender({ panelOpen: true });
    await waitFor(() => expect(result.current.staged?.jobId).toBe(saved.jobId));
  });

  it("aborts a generation download and ignores a late result after cancel", async () => {
    const client = await import("@/lib/theme/engineResult/client");
    let finish!: (result: Awaited<ReturnType<typeof client.downloadAiJobResult>>) => void;
    vi.mocked(client.downloadAiJobResult).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/ai/jobs") return Response.json({ jobId: "job", created: true });
      if (url.split("?")[0] === "/api/ai/jobs/job") return Response.json({ id: "job", status: "succeeded", done: true, steps: [], issues: [] });
      return Response.json({ engineConfigured: true, engineHost: null });
    }));
    const { result } = renderHook(() => useAiJob());
    await act(async () => { await result.current.submit({ concept: "test", quality: 2, bubbleStructure: "auto", files: [] }); });
    await waitFor(() => expect(result.current.downloading).toBe(true));
    const signal = vi.mocked(client.downloadAiJobResult).mock.calls[0][1]!.signal!;
    act(() => result.current.cancel());
    expect(signal.aborted).toBe(true);
    await act(async () => { finish({ ...client.loadFixtureEngineResult(), changes: null }); });
    expect(result.current.staged).toBeNull();
    expect(result.current.progress.state).toBe("cancelled");
  });

  it.each([false, true])("restores an applied autosave safely (offline: %s)", async offline => {
    const client = await import("@/lib/theme/engineResult/client");
    const saved = { schema: 1 as const, jobId: "saved-job", prompt: "저장된 고양이", quality: 4, appliedRevision: 2, baseline: {}, appliedAt: "2026-12-01T00:00:00Z" };
    if (offline) vi.mocked(client.downloadAiJobResult).mockRejectedValue(new Error("offline"));
    else vi.mocked(client.downloadAiJobResult).mockResolvedValue({ manifest: { jobId: saved.jobId, plan: { titleKo: "고양이" } }, files: new Map(), changes: null } as never);
    const { result } = renderHook(() => useAiJob({ restoredProject: saved, panelOpen: true }));
    await waitFor(() => expect(client.downloadAiJobResult).toHaveBeenCalledWith("saved-job", expect.objectContaining({ signal: expect.any(AbortSignal) })));
    expect(result.current.submittedRequest).toMatchObject({ concept: saved.prompt, quality: 4 });
    expect(result.current.lastJobId).toBe("saved-job");
    if (!offline) await waitFor(() => expect(result.current.staged?.jobId).toBe("saved-job"));
    expect(result.current.error).toBeNull();
    expect(result.current.progress.state).toBe("idle");
    expect(result.current.progress.hasUnreadReady).toBe(false);
  });

  it.each(["job-b", undefined])("clears restored A when switching to %s", async nextJobId => {
    const client = await import("@/lib/theme/engineResult/client");
    const saved = { schema: 1 as const, jobId: "job-a", prompt: "프로젝트 A", appliedRevision: 1, baseline: {}, appliedAt: "2026-12-01T00:00:00Z" };
    vi.mocked(client.downloadAiJobResult).mockImplementation(async jobId => ({
      manifest: { jobId, plan: { titleKo: jobId } }, files: new Map(), changes: null,
    } as never));
    const { result, rerender } = renderHook(
      ({ project }: { project: typeof saved | undefined }) => useAiJob({ restoredProject: project, panelOpen: true }),
      { initialProps: { project: saved as typeof saved | undefined } },
    );
    await waitFor(() => expect(result.current.staged?.jobId).toBe("job-a"));
    // B cannot be fetched: A must still disappear immediately.
    vi.mocked(client.downloadAiJobResult).mockRejectedValue(new Error("offline"));
    rerender({ project: nextJobId ? { ...saved, jobId: nextJobId, prompt: "프로젝트 B" } : undefined });
    expect(result.current.staged).toBeNull();
    expect(result.current.lastJobId).toBe(nextJobId ?? null);
    if (nextJobId) {
      await waitFor(() => expect(client.downloadAiJobResult).toHaveBeenCalledWith("job-b", expect.objectContaining({ signal: expect.any(AbortSignal) })));
      expect(result.current.submittedRequest?.concept).toBe("프로젝트 B");
      // Applied restore state suppresses a ready badge after B eventually loads.
      expect(result.current.progress.state).toBe("idle");
    } else {
      expect(result.current.submittedRequest).toBeNull();
      const fixture = client.loadFixtureEngineResult();
      act(() => result.current.loadFixture());
      expect(result.current.staged?.jobId).toBe(fixture.manifest.jobId);
      expect(result.current.progress.state).toBe("ready");
    }
  });

  it("restores B assets after A and omits an empty legacy prompt", async () => {
    const client = await import("@/lib/theme/engineResult/client");
    vi.mocked(client.downloadAiJobResult).mockImplementation(async jobId => ({
      manifest: { jobId, plan: { titleKo: jobId } }, files: new Map(), changes: null,
    } as never));
    const saved = { schema: 1 as const, jobId: "job-a", prompt: "A", appliedRevision: 1, baseline: {}, appliedAt: "2026-12-01T00:00:00Z" };
    const { result, rerender } = renderHook(({ project }) => useAiJob({ restoredProject: project, panelOpen: true }), { initialProps: { project: saved } });
    await waitFor(() => expect(result.current.staged?.jobId).toBe("job-a"));
    rerender({ project: { ...saved, jobId: "job-b", prompt: "  " } });
    expect(result.current.submittedRequest).toBeNull();
    await waitFor(() => expect(result.current.staged?.jobId).toBe("job-b"));
    expect(result.current.progress.state).toBe("idle");
  });

  it("tracks unread ready state when panel is closed and clears it on panel open or markApplied", async () => {
    const client = await import("@/lib/theme/engineResult/client");
    vi.mocked(client.downloadAiJobResult).mockResolvedValue({
      changes: null,
      manifest: {
        jobId: "job-1",
        plan: { titleKo: "고양이" },
        slots: { ios: [], android: [] },
        bubbles: {},
      } as never,
      files: new Map([["a.png", await makeMinimalZipBlob()]]),
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/ai/config") {
          return new Response(JSON.stringify({ engineConfigured: true, engineHost: "engine.local" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/ai/jobs") {
          return new Response(JSON.stringify({ jobId: "job-1", created: true }), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.split("?")[0] === "/api/ai/jobs/job-1") {
          return new Response(
            JSON.stringify({
              id: "job-1",
              status: "succeeded",
              done: true,
              steps: [{ name: "mascot-1", status: "succeeded" }],
              issues: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ error: "not mocked" }), { status: 500 });
      }),
    );

    const { result, rerender } = renderHook(
      ({ panelOpen }: { panelOpen: boolean }) => useAiJob({ panelOpen }),
      { initialProps: { panelOpen: false } },
    );

    let ok = false;
    await act(async () => {
      ok = await result.current.submit({
        concept: "치즈 고양이",
        quality: 2,
        bubbleStructure: "auto",
        files: [],
      });
    });

    expect(ok).toBe(true);
    await waitFor(() => {
      expect(result.current.progress.state).toBe("ready");
    });
    expect(result.current.progress.hasUnreadReady).toBe(true);
    expect(result.current.lastJobId).toBe("job-1");

    rerender({ panelOpen: true });
    await waitFor(() => {
      expect(result.current.progress.hasUnreadReady).toBe(false);
    });
    rerender({ panelOpen: false });
    rerender({ panelOpen: true });
    expect(result.current.lastJobId).toBe("job-1");
    expect(result.current.progress.state).toBe("ready");

    act(() => {
      result.current.markApplied();
    });
    expect(result.current.progress.state).toBe("idle");
  });

  it("returns false on submit error and supports cancel", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/ai/config") {
          return new Response(JSON.stringify({ engineConfigured: true, engineHost: "engine.local" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/ai/jobs") {
          return new Response(JSON.stringify({ error: "요청 실패" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ error: "not mocked" }), { status: 500 });
      }),
    );

    const { result } = renderHook(() => useAiJob({ panelOpen: true }));
    let ok = true;
    await act(async () => {
      ok = await result.current.submit({
        concept: "실패 테스트",
        quality: 2,
        bubbleStructure: "auto",
        files: [],
      });
    });

    expect(ok).toBe(false);
    expect(result.current.error).toBe("요청 실패");
    expect(result.current.progress.state).toBe("failed");

    act(() => {
      result.current.cancel();
    });
    expect(result.current.progress.state).toBe("cancelled");
  });

  it("supports resume(), idempotency for same jobId, idempotencyKey forwarding, and active job restore", async () => {
    const client = await import("@/lib/theme/engineResult/client");
    vi.mocked(client.downloadAiJobResult).mockResolvedValue({
      changes: null,
      manifest: {
        jobId: "job-resume",
        plan: { titleKo: "이어받기" },
        slots: { ios: [], android: [] },
        bubbles: {},
      } as never,
      files: new Map(),
    });

    let jobStatusCalls = 0;
    let capturedIdempotencyKey: string | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/ai/config") {
          return new Response(JSON.stringify({ engineConfigured: true, engineHost: "engine.local" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/ai/jobs") {
          const formData = init?.body instanceof FormData ? init.body : null;
          capturedIdempotencyKey = formData ? String(formData.get("idempotencyKey") ?? "") : null;
          return new Response(JSON.stringify({ jobId: "job-key", created: true }), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.split("?")[0] === "/api/ai/jobs/job-resume") {
          jobStatusCalls += 1;
          return new Response(
            JSON.stringify({
              id: "job-resume",
              status: "running",
              done: false,
              steps: [],
              issues: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.split("?")[0] === "/api/ai/jobs/job-key") {
          return new Response(
            JSON.stringify({
              id: "job-key",
              status: "succeeded",
              done: true,
              steps: [],
              issues: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ error: "not mocked" }), { status: 500 });
      }),
    );

    const { result, unmount } = renderHook(() => useAiJob({ enabled: true, panelOpen: true }));

    act(() => {
      result.current.resume({ jobId: "job-resume", concept: "이어받은 컨셉" });
      result.current.resume({ jobId: "job-resume", concept: "이어받은 컨셉" });
    });

    expect(result.current.submittedRequest?.concept).toBe("이어받은 컨셉");
    expect(result.current.canRetry).toBe(false);
    await waitFor(() => {
      expect(jobStatusCalls).toBe(1);
    });
    expect(window.sessionStorage.getItem("kakaotalk-theme-maker:ai-active-job:v1")).toContain("job-resume");

    unmount();

    const restored = renderHook(() => useAiJob({ enabled: true, panelOpen: true }));
    await waitFor(() => {
      expect(restored.result.current.submittedRequest?.concept).toBe("이어받은 컨셉");
    });

    await act(async () => {
      await restored.result.current.submit({
        concept: "새 요청",
        quality: 2,
        bubbleStructure: "auto",
        files: [],
        idempotencyKey: "tpl-abc-123",
      });
    });

    expect(capturedIdempotencyKey).toBe("tpl-abc-123");
    await waitFor(() => {
      expect(restored.result.current.progress.state).toBe("ready");
    });
    expect(window.sessionStorage.getItem("kakaotalk-theme-maker:ai-active-job:v1")).toBeNull();
  });
});

describe("incremental AI preview", () => {
  const sha = (n: number) => n.toString(16).padStart(64, "0");
  const item = (n: number) => ({ group: "kit" as const, slotIds: [`s${n}`], assetPath: `kit/${n}.png`, assetId: `a${n}`, sha256: sha(n), bytes: 3, width: 1, height: 1 });
  const running = (progress?: unknown) => ({ id: "job", status: "running", done: false, steps: [], issues: [], ...(progress ? { progress } : {}) });
  const submitInput = { concept: "test", quality: 2, bubbleStructure: "auto" as const, files: [] };
  let statuses: unknown[];
  let fileCalls: string[];
  let fileSignals: (AbortSignal | undefined)[];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    statuses = [];
    fileCalls = [];
    fileSignals = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/ai/config") return Response.json({ engineConfigured: true, engineHost: null });
      if (url === "/api/ai/jobs") return Response.json({ jobId: "job", created: true });
      if (url.startsWith("/api/ai/jobs/job?")) return Response.json(statuses.length > 1 ? statuses.shift() : statuses[0]);
      if (url.includes("/files/")) { fileCalls.push(url); fileSignals.push(init?.signal ?? undefined); return new Response("img"); }
      return Response.json({ error: "not mocked" }, { status: 500 });
    }));
  });
  afterEach(() => {
    vi.useRealTimers();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  const tick = (ms = 3000) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it("downloads new shas as they become ready and reuses them for the final download", async () => {
    const client = await import("@/lib/theme/engineResult/client");
    statuses = [
      running({ seq: 1, planReady: true, plan: { titleKo: "고양이" }, ready: [item(1)] }),
      running({ seq: 2, planReady: true, plan: { titleKo: "고양이" }, ready: [item(1), item(2)] }),
      { id: "job", status: "succeeded", done: true, steps: [], issues: [] },
    ];
    vi.mocked(client.downloadAiJobResult).mockImplementation(async () => ({ ...client.loadFixtureEngineResult(), changes: null }));
    const { result } = renderHook(() => useAiJob());
    await act(async () => { await result.current.submit(submitInput); });
    await tick(0);
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url) === "/api/ai/jobs/job?progress=1")).toBe(true);
    expect(result.current.partial?.files.size).toBe(1);
    expect(result.current.staged).toBeNull();

    await tick();
    expect(result.current.partial?.files.size).toBe(2);
    expect(fileCalls).toHaveLength(2); // sha 1 was fetched only once

    await tick();
    const options = vi.mocked(client.downloadAiJobResult).mock.calls[0][1]!;
    expect([...options.reuse!.keys()].sort()).toEqual([sha(1), sha(2)]);
    expect(result.current.staged?.jobId).toBe("job");
    expect(result.current.partial).toBeNull();
  });

  it("freezes bubble material only once bubbles.final is true", async () => {
    statuses = [
      running({ seq: 1, planReady: true, ready: [item(1)], bubbles: { characterPath: "processed/mascot-1.png", final: false } }),
      running({ seq: 2, planReady: true, ready: [item(1)], bubbles: { characterPath: "processed/mascot-1.png", partnerPath: null, final: true } }),
      running({ seq: 3, planReady: true, ready: [item(1)], bubbles: { characterPath: "processed/other.png", partnerPath: null, final: true } }),
    ];
    const { result } = renderHook(() => useAiJob());
    await act(async () => { await result.current.submit(submitInput); });
    await tick(0);
    expect(result.current.partial?.bubbles).toBeUndefined();
    await tick();
    expect(result.current.partial?.bubbles).toMatchObject({ final: true, characterPath: "processed/mascot-1.png" });
    await tick();
    expect(result.current.partial?.bubbles?.characterPath).toBe("processed/mascot-1.png");
  });

  it("drops the partial preview when the job fails", async () => {
    statuses = [
      running({ seq: 1, planReady: false, ready: [item(1)] }),
      { id: "job", status: "failed", done: true, steps: [], issues: [{ image: "x", kind: "provider", whatKo: "실패" }] },
    ];
    const { result } = renderHook(() => useAiJob());
    await act(async () => { await result.current.submit(submitInput); });
    await tick(0);
    expect(result.current.partial).not.toBeNull();
    await tick();
    expect(result.current.partial).toBeNull();
    expect(result.current.error).toBe("실패 사용한 크레딧이 있다면 자동 환불됩니다.");
  });

  it("aborts in-flight preview fetches and clears the partial preview on cancel", async () => {
    statuses = [running({ seq: 1, planReady: false, ready: [item(1)] })];
    const { result } = renderHook(() => useAiJob());
    await act(async () => { await result.current.submit(submitInput); });
    await tick(0);
    expect(fileSignals[0]).toBeInstanceOf(AbortSignal);
    act(() => result.current.cancel());
    expect(fileSignals[0]!.aborted).toBe(true);
    expect(result.current.partial).toBeNull();
  });

  it("keeps working against an old engine without progress", async () => {
    const client = await import("@/lib/theme/engineResult/client");
    statuses = [running(), { id: "job", status: "succeeded", done: true, steps: [], issues: [] }];
    vi.mocked(client.downloadAiJobResult).mockImplementation(async () => ({ ...client.loadFixtureEngineResult(), changes: null }));
    const { result } = renderHook(() => useAiJob());
    await act(async () => { await result.current.submit(submitInput); });
    await tick(0);
    expect(result.current.partial).toBeNull();
    await tick();
    expect(fileCalls).toHaveLength(0);
    expect(vi.mocked(client.downloadAiJobResult).mock.calls[0][1]!.reuse!.size).toBe(0);
    expect(result.current.staged?.jobId).toBeTruthy();
  });
});

it("keeps the original prompt and accumulates ready intent and revision text", async () => {
  const client = await import("@/lib/theme/engineResult/client");
  const project = { schema: 1 as const, jobId: "thread-job", prompt: "original prompt", appliedRevision: 1, baseline: {}, appliedAt: "2026-12-18T00:00:00Z" };
  vi.mocked(client.requestAiRevision).mockResolvedValue({ httpStatus: 200, response: { status: "ready", targets: ["background"], preserved: ["character"], wording: { background: "파란색" } } });
  const hook = renderHook(() => useAiJob({ enabled: false, restoredProject: project }));
  try {
    await act(async () => { await hook.result.current.submitRevision({ jobId: project.jobId, instruction: "blue background" }, { appliedRevision: 1 }); });
    expect(hook.result.current.submittedRequest).toBeNull();
    expect(project.prompt).toBe("original prompt");
    expect(hook.result.current.thread.map(entry => entry.kind)).toEqual(["user", "user", "intent"]);
    expect(hook.result.current.revisionPhase.phase).toBe("confirm");
    act(() => hook.result.current.resolveIntent("edited"));
    expect(hook.result.current.thread[2].intent?.resolution).toBe("edited");
  } finally { hook.unmount(); vi.clearAllMocks(); }
});

it.each([409, 503, 0])("rotates only closed revision keys and never duplicates retry user text: %s", async status => {
  const client = await import("@/lib/theme/engineResult/client");
  const request = vi.mocked(client.requestAiRevision);
  request.mockReset();
  request.mockRejectedValueOnce(status ? new client.AiEngineClientError("closed or unavailable", status) : new TypeError("offline"));
  const hook = renderHook(() => useAiJob({ enabled: false }));
  try {
    await act(async () => { await hook.result.current.submitRevision({ jobId: "j", instruction: "one request" }, { appliedRevision: 1 }); });
    const firstKey = request.mock.calls[0][1].idempotencyKey;
    request.mockResolvedValueOnce({ httpStatus: 200, response: { status: "nothing", preserved: [] } });
    await act(async () => { await hook.result.current.retryRevision(); });
    if (status === 409) expect(request.mock.calls[1][1].idempotencyKey).not.toBe(firstKey);
    else expect(request.mock.calls[1][1].idempotencyKey).toBe(firstKey);
    expect(hook.result.current.thread.filter(entry => entry.kind === "user")).toHaveLength(1);
  } finally { hook.unmount(); vi.clearAllMocks(); }
});
it.each(["succeeded", "failed"] as const)("deduplicates restored and repeated terminal revision entries: %s", async state => {
  const client = await import("@/lib/theme/engineResult/client");
  const revision = { id: "repeat-rev", state, targets: [], preserved: [], createdAt: "2026-12-18T00:00:00Z", imageCalls: 0, failures: [], noticesKo: [], baseManifestRevision: 1, links: { manifest: "/manifest" } };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ revisions: [revision] })));
  const fixture = client.loadFixtureEngineResult();
  vi.mocked(client.downloadAiJobResult).mockResolvedValue({ ...fixture, changes: { since: 1, slotIds: [] } });
  const id = state === "failed" ? "rev-error-repeat-rev" : "rev-result-repeat-rev";
  const project = { schema: 1 as const, jobId: `j-${state}`, appliedRevision: 1, baseline: {}, appliedAt: revision.createdAt, thread: [{ id, at: revision.createdAt, kind: "result" as const, text: "saved result" }] };
  const hook = renderHook(() => useAiJob({ enabled: false, restoredProject: project }));
  try {
    for (let i = 0; i < 2; i++) {
      act(() => hook.result.current.resumeRevision(`j-${state}`, revision.id, 1));
      await waitFor(() => expect(hook.result.current.revisionPhase.phase).toBe(state === "failed" ? "failed" : "staged"));
    }
    expect(hook.result.current.thread.filter(entry => entry.id === id)).toHaveLength(1);
    expect(hook.result.current.thread[0].text).toBe("saved result");
  } finally { hook.unmount(); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});


it("rejects same-tick confirmations before they can replace the active epoch", async () => {
 const client = await import("@/lib/theme/engineResult/client");
 const request = vi.mocked(client.requestAiRevision); request.mockReset();
 request.mockResolvedValueOnce({ httpStatus: 200, response: { status: "ready", targets: ["character"], preserved: [], wording: {} } });
 const hook = renderHook(() => useAiJob({ enabled: false }));
 await act(async () => { await hook.result.current.submitRevision({ jobId: "j", instruction: "캐릭터" }, { appliedRevision: 1 }); });
 let finish!: (v: Awaited<ReturnType<typeof client.requestAiRevision>>) => void;
 request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
 await act(async () => {
  const first = hook.result.current.confirmRevision(["character"]);
  expect(await hook.result.current.confirmRevision(["character"])).toBe(false);
  finish({ httpStatus: 200, response: { status: "nothing", preserved: [] } }); await first;
 });
 expect(request).toHaveBeenCalledTimes(2); hook.unmount();
});
it("rotates a refunded failure key before the first retry", async () => {
 const client = await import("@/lib/theme/engineResult/client");
 const request = vi.mocked(client.requestAiRevision); request.mockReset();
 const revision = { id: "failed-rev", state: "failed", targets: [], preserved: [], createdAt: "2026-12-19T00:00:00Z", imageCalls: 0, failures: [], noticesKo: [], baseManifestRevision: 1 };
 vi.stubGlobal("fetch", vi.fn(async () => Response.json({ revisions: [revision] })));
 request.mockResolvedValueOnce({ httpStatus: 202, response: { status: "queued", targets: [], preserved: [], revision: { ...revision, state: "queued" } } });
 const hook = renderHook(() => useAiJob({ enabled: false }));
 await act(async () => { await hook.result.current.submitRevision({ jobId: "j", instruction: "캐릭터", confirmedKinds: ["character"] }, { appliedRevision: 1 }); });
 await waitFor(() => expect(hook.result.current.revisionPhase.phase).toBe("failed"));
 const key = request.mock.calls[0][1].idempotencyKey;
 request.mockResolvedValueOnce({ httpStatus: 200, response: { status: "nothing", preserved: [] } });
 await act(async () => { await hook.result.current.retryRevision(); });
 expect(request.mock.calls[1][1].idempotencyKey).not.toBe(key);
 hook.unmount(); vi.unstubAllGlobals();
});
it.each([0, 503])("backs off three transient revision polling failures: %s", async status => {
 vi.useFakeTimers();
 const fetcher = vi.fn(async () => { if (!status) throw new TypeError("offline"); return Response.json({}, { status }); });
 vi.stubGlobal("fetch", fetcher);
 const hook = renderHook(() => useAiJob({ enabled: false }));
 try {
  await act(async () => { hook.result.current.resumeRevision("j", "r", 1); await vi.advanceTimersByTimeAsync(0); });
  expect(hook.result.current.revisionPhase.phase).not.toBe("failed");
  await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
  expect(hook.result.current.revisionPhase.phase).toBe("failed");
 } finally { hook.unmount(); vi.useRealTimers(); vi.unstubAllGlobals(); }
});

it("reopens only the saved changed slots without engine I/O", async () => {
 const { revisionSnapshot } = await import("@/lib/theme/engineResult/revisionSnapshot");
 const client = await import("@/lib/theme/engineResult/client");
 const fixture = client.loadFixtureEngineResult();
 const revision = { id:"history-test",state:"succeeded" as const,targets:[],preserved:[],createdAt:"2026-12-19T00:00:00Z",imageCalls:0,failures:[],noticesKo:[],baseManifestRevision:1 };
 await revisionSnapshot("history-job:history-test",{...fixture,jobId:"history-job",revision,since:1,changedSlotIds:["changed-slot"]});
 const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
 const hook=renderHook(()=>useAiJob({enabled:false}));
 try {
  act(()=>hook.result.current.resumeRevision("history-job","history-test",1,1));
  await waitFor(()=>expect(hook.result.current.revisionPhase.phase).toBe("staged"));
  const phase=hook.result.current.revisionPhase;
  if(phase.phase === "staged") expect(phase.staged.changedSlotIds).toEqual(["changed-slot"]);
  expect(fetchMock).not.toHaveBeenCalled();
 } finally {hook.unmount();vi.unstubAllGlobals();}
});

it("omits a missing base on retry and subsequent requests despite stale editor input",async()=>{
 const client=await import("@/lib/theme/engineResult/client");
 const request=vi.mocked(client.requestAiRevision);request.mockReset();
 request.mockRejectedValueOnce(new client.AiEngineClientError("기준 버전 없음",409,"BASE_REVISION_NOT_FOUND"));
 request.mockResolvedValue({httpStatus:200,response:{status:"nothing",preserved:[]}});
 const hook=renderHook(()=>useAiJob({enabled:false}));
 try {
  const input={jobId:"missing-base-job",instruction:"배경",baseManifestRevision:99};
  await act(async()=>{await hook.result.current.submitRevision(input,{appliedRevision:99});});
  expect(hook.result.current.notice).toContain("최신 버전");
  await act(async()=>{await hook.result.current.retryRevision();});
  await act(async()=>{await hook.result.current.submitRevision(input,{appliedRevision:99});});
  expect(request.mock.calls[0][1].baseManifestRevision).toBe(99);
  expect(request.mock.calls[1][1].baseManifestRevision).toBeUndefined();
  expect(request.mock.calls[2][1].baseManifestRevision).toBeUndefined();
 } finally {hook.unmount();}
});
it.each([0,1])("requires paid confirmation and only auto-runs free single targets: %s",async freeRevisionsRemaining=>{
 const client=await import("@/lib/theme/engineResult/client");
 const request=vi.mocked(client.requestAiRevision);request.mockReset();
 request.mockResolvedValueOnce({httpStatus:200,response:{status:"ready",targets:["background"],preserved:[],wording:{}}});
 request.mockResolvedValue({httpStatus:200,response:{status:"nothing",preserved:[]}});
 vi.stubGlobal("fetch",vi.fn(async()=>Response.json({engineConfigured:true,engineHost:null,billing:{freeRevisionsRemaining,credits:10,revisionCost:1,generateCost:2,freeRevisionsPerJob:2}})));
 const hook=renderHook(()=>useAiJob({enabled:true,panelOpen:false}));
 try {
  await waitFor(()=>expect(hook.result.current.config?.billing?.freeRevisionsRemaining).toBe(freeRevisionsRemaining));
  await act(async()=>{await hook.result.current.submitRevision({jobId:"billing-confirm",instruction:"배경"},{appliedRevision:1});});
  expect(request).toHaveBeenCalledTimes(freeRevisionsRemaining ? 2 : 1);
  if(!freeRevisionsRemaining){
   expect(hook.result.current.revisionPhase.phase).toBe("confirm");
   await act(async()=>{await hook.result.current.confirmRevision(["background"]);});
   expect(request).toHaveBeenCalledTimes(2);
  }
 } finally {hook.unmount();vi.unstubAllGlobals();}
});
