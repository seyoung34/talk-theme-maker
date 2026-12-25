// @vitest-environment happy-dom
import { act, renderHook, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";

const download = vi.hoisted(() => vi.fn());
vi.mock("@/lib/theme/engineResult/client", async original => ({ ...await original<typeof import("@/lib/theme/engineResult/client")>(), downloadAiJobResult: download }));
vi.mock("@/lib/theme/engineResult/applyToEditor", () => ({ assembleEngineResultForEditor: async (manifest: unknown) => ({ ok: true, manifest, roleDraft: {} }) }));
vi.mock("@/lib/theme/engineResult/aiProject", async original => ({ ...await original<typeof import("@/lib/theme/engineResult/aiProject")>(), captureBaseline: () => ({}) }));

import { loadFixtureEngineResult } from "@/lib/theme/engineResult/client";
import { restoreTemplateAiProject } from "@/lib/theme/engineResult/restoreTemplateAiProject";
import { useAiHistoryResume } from "./useAiHistoryResume";
import { useAiJob } from "./useAiJob";

const fixture = loadFixtureEngineResult();
const jobId = fixture.manifest.jobId;
const project: AiProjectState = { schema: 1, jobId, appliedRevision: 1, appliedAt: "2026-12-01T00:00:00Z", baseline: {}, prompt: "고양이" };

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => String(input).includes("/detail")
    ? Response.json({ engineJobId: jobId, concept: "고양이", thread: [] })
    : Response.json({ engineConfigured: true, engineHost: null })));
});
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState({}, "", "/"); vi.clearAllMocks(); });

it("downloads once when resuming from history with the panel open", async () => {
  window.history.replaceState({}, "", `/edit?aiJob=${jobId}`);
  download.mockImplementation(async (_id, options) => { await options.beforeFiles(); return { ...fixture, changes: null }; });
  const { result } = renderHook(() => {
    const [restored, setRestored] = useState<AiProjectState>();
    const job = useAiJob({ restoredProject: restored, panelOpen: true, platform: "ios" });
    useAiHistoryResume({ ready: true, notice: () => {}, beginRestore: job.beginRestore, apply: async () => { setRestored(project); return { ok: true } as never; } });
    return job;
  });
  await waitFor(() => expect(result.current.staged?.jobId).toBe(jobId));
  await waitFor(() => expect(result.current.submittedRequest?.concept).toBe("고양이"));
  expect(result.current.restoring).toBe(false);
  expect(result.current.progress.state).toBe("idle");
  expect(download).toHaveBeenCalledTimes(1);
});

it("downloads once when a saved template restores its AI project with the panel open", async () => {
  download.mockResolvedValue({ ...fixture, changes: null });
  const { result } = renderHook(() => {
    const [restored, setRestored] = useState<AiProjectState>();
    return { job: useAiJob({ restoredProject: restored, panelOpen: true, platform: "ios" }), setRestored };
  });
  await act(async () => {
    const session = result.current.job.beginRestore(jobId, () => {});
    const restored = await restoreTemplateAiProject(jobId, "ios", "basic", { signal: session.signal, onFile: session.onFile });
    result.current.setRestored(restored.project);
    session.done(restored);
  });
  await waitFor(() => expect(result.current.job.staged?.jobId).toBe(jobId));
  expect(download).toHaveBeenCalledTimes(1);
});

it("publishes arrived files while loading and blocks AI calls until done", async () => {
  download.mockImplementation((_id, options) => {
    options.onFile({ manifest: fixture.manifest, paths: [[...fixture.files.keys()][0]], blob: new Blob(["x"]) });
    return new Promise(() => {});
  });
  const { result } = renderHook(() => useAiJob({ restoredProject: project, panelOpen: true, platform: "android" }));
  await waitFor(() => expect(result.current.restore?.preview?.files.size).toBe(1));
  expect(result.current.restoring).toBe(true);
  expect(result.current.staged).toBeNull();
  expect(download.mock.calls[0][1]).toMatchObject({ priorityPlatform: "android" });
  await act(async () => {
    expect(await result.current.submit({ concept: "새 테마", quality: 2, bubbleStructure: "auto", files: [] })).toBe(false);
    expect(await result.current.submitRevision({ jobId, instruction: "배경" }, { appliedRevision: 1 })).toBe(false);
  });
  expect(vi.mocked(fetch).mock.calls.every(([url]) => String(url).startsWith("/api/ai/config"))).toBe(true);
});

it("keeps a failure visible until the user retries", async () => {
  download.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ ...fixture, changes: null });
  const { result, rerender } = renderHook(({ panelOpen }) => useAiJob({ restoredProject: project, panelOpen }), { initialProps: { panelOpen: true } });
  await waitFor(() => expect(result.current.restore?.status).toBe("error"));
  rerender({ panelOpen: false });
  rerender({ panelOpen: true });
  expect(download).toHaveBeenCalledTimes(1);
  act(() => result.current.restore!.retry());
  await waitFor(() => expect(result.current.staged?.jobId).toBe(jobId));
  expect(result.current.restore).toBeNull();
  expect(download).toHaveBeenCalledTimes(2);
});

it("aborts its own download when the panel closes and restarts on reopen", async () => {
  download.mockImplementation(() => new Promise(() => {}));
  const { result, rerender } = renderHook(({ panelOpen }) => useAiJob({ restoredProject: project, panelOpen }), { initialProps: { panelOpen: true } });
  const signal: AbortSignal = download.mock.calls[0][1].signal;
  rerender({ panelOpen: false });
  expect(signal.aborted).toBe(true);
  expect(result.current.restore).toBeNull();
  rerender({ panelOpen: true });
  expect(download).toHaveBeenCalledTimes(2);
});
