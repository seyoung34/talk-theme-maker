// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAiJob } from "./useAiJob";
import { createAiJob, getAiJobStatus, downloadAiJobResult, loadFixtureEngineResult, AiEngineClientError } from "@/lib/theme/engineResult/client";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { aiActiveJobStorageKey } from "@/components/project/aiStartHandoff";
vi.mock("@/lib/analytics/ga4", () => ({ trackAnalyticsEvent: vi.fn() }));
vi.mock("@/lib/theme/engineResult/client", async original => ({
  ...await original<typeof import("@/lib/theme/engineResult/client")>(),
  createAiJob: vi.fn(), getAiJobStatus: vi.fn(), downloadAiJobResult: vi.fn(),
  fetchAiEngineConfig: vi.fn(async () => ({ engineConfigured: true, engineHost: null })),
}));
const payload = { concept: "봄", quality: 2, bubbleStructure: "auto" as const, files: [] };
beforeEach(() => {
  vi.clearAllMocks(); window.sessionStorage.clear();
  vi.mocked(createAiJob).mockResolvedValue({ jobId: "job", created: true });
  vi.mocked(getAiJobStatus).mockResolvedValue({ id: "job", status: "running", done: false, steps: [], issues: [] });
  vi.mocked(downloadAiJobResult).mockResolvedValue({ ...loadFixtureEngineResult(), changes: null });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); window.sessionStorage.clear(); });
it("tracks accepted submit and cancellation once", async () => {
  const { result } = renderHook(() => useAiJob({ platform: "ios" }));
  await act(async () => { await result.current.submit(payload); });
  expect(trackAnalyticsEvent).toHaveBeenCalledWith("ai_generation_started", expect.objectContaining({ entry: "edit_panel", platform: "ios" }));
  act(() => { result.current.cancel(); result.current.cancel(); });
  expect(vi.mocked(trackAnalyticsEvent).mock.calls.filter(([name]) => name === "ai_first_preview_ready")).toHaveLength(1);
  expect(result.current.generationFailure).toBeNull();
});
it("preserves handoff timestamp and reports staging elapsed time", async () => {
  vi.mocked(getAiJobStatus).mockResolvedValue({ id: "job", status: "succeeded", done: true, steps: [], issues: [] });
  const startedAt = Date.now() - 1500;
  const { result } = renderHook(() => useAiJob({ platform: "android" }));
  act(() => result.current.resume({ jobId: "job", concept: "봄", startedAt, entry: "template_prompt" }));
  expect(JSON.parse(window.sessionStorage.getItem(aiActiveJobStorageKey)!).startedAt).toBe(startedAt);
  await waitFor(() => expect(result.current.staged).not.toBeNull());
  expect(trackAnalyticsEvent).toHaveBeenCalledWith("ai_first_preview_ready", expect.objectContaining({ entry: "template_prompt", outcome: "ready", ttfp_ms: expect.any(Number) }));
});
it("automatic resume and fixture do not report TTFP", async () => {
  window.sessionStorage.setItem(aiActiveJobStorageKey, JSON.stringify({ jobId: "job", concept: "봄", startedAt: Date.now() - 5000 }));
  const { result } = renderHook(() => useAiJob());
  await waitFor(() => expect(result.current.pollingJobId).toBe("job"));
  act(() => result.current.loadFixture());
  expect(trackAnalyticsEvent).not.toHaveBeenCalled();
});
// @good-test 2026-12-07 로컬: components/project/hooks/useAiJob.ts의 실수를 잡아냈다.
it("separates pre-acceptance safety rejection from apply errors", async () => {
  vi.mocked(createAiJob).mockRejectedValue(new AiEngineClientError("refused", 403, "MODERATION_BLOCKED"));
  const { result } = renderHook(() => useAiJob());
  await act(async () => { await result.current.submit(payload); });
  expect(result.current.generationFailure).toEqual({ kind: "safety" });
  expect(trackAnalyticsEvent).toHaveBeenCalledWith("ai_prompt_failed", { code: "MODERATION_BLOCKED" });
  expect(trackAnalyticsEvent).not.toHaveBeenCalledWith("ai_first_preview_ready", expect.anything());
  act(() => result.current.cancel());
  act(() => result.current.setError("apply failed"));
  expect(result.current.generationFailure).toBeNull();
});
it.each(["job", "download", "status"])("reports generation failure at %s", async stage => {
  if (stage === "status") vi.mocked(getAiJobStatus).mockRejectedValue(new TypeError("fetch failed"));
  else vi.mocked(getAiJobStatus).mockResolvedValue({ id: "job", status: stage === "job" ? "failed" : "succeeded", done: true, steps: [], issues: stage === "job" ? [{ kind: "policy", whatKo: "refused", image: "" }] : [] });
  if (stage === "download") vi.mocked(downloadAiJobResult).mockRejectedValue(new Error("download failed"));
  const { result } = renderHook(() => useAiJob());
  await act(async () => { await result.current.submit(payload); });
  await waitFor(() => expect(result.current.generationFailure).not.toBeNull());
  expect(trackAnalyticsEvent).toHaveBeenCalledWith("ai_first_preview_ready", expect.objectContaining({ outcome: "failed", failure_kind: stage === "job" ? "safety" : stage === "status" ? "network" : "unknown" }));
});
