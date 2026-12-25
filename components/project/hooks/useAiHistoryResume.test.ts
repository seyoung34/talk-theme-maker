// @vitest-environment happy-dom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
// `download`는 상세 확인을 통과한 뒤의 파일 다운로드, `manifest`는 매니페스트 요청을 센다.
const { download, manifest: manifestRequest } = vi.hoisted(() => ({ download: vi.fn(), manifest: vi.fn() }));
vi.mock("@/lib/theme/engineResult/client", () => ({ downloadAiJobResult: async (id: string, options: { beforeFiles?: () => Promise<unknown> }) => { manifestRequest(id, options); await options.beforeFiles?.(); return download(id, options); } }));
import { useAiHistoryResume } from "./useAiHistoryResume";

const detail = (extra: Record<string, unknown> = {}) => Response.json({ engineJobId: "engine", concept: "처음 요청", titleKo: "봄날 고양이", thread: [], ...extra });
const createOptions = () => ({ jobId: "engine" as string | null, apply: vi.fn().mockResolvedValue({ ok: true }), onLoaded: vi.fn(), onFailed: vi.fn() });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.history.replaceState({ editor: "state" }, "", "/edit?aiJob=engine&platform=ios#preview");
  download.mockResolvedValue({ manifest: { revision: 3 }, files: new Map() });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState({}, "", "/"); vi.clearAllMocks(); });

it("restores server concept and user thread, then hands over the AI title and clears only aiJob", async () => {
  const thread = [{ id: "r1", at: "2026-12-19T00:00:00Z", kind: "user", text: "배경 수정" }];
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(detail({ thread })));
  const options = createOptions();
  renderHook(() => useAiHistoryResume(options));
  await waitFor(() => expect(options.onLoaded).toHaveBeenCalledWith("봄날 고양이"));
  expect(options.apply).toHaveBeenCalledWith({ revision: 3 }, new Map(), { prompt: "처음 요청", thread });
  expect(options.onFailed).not.toHaveBeenCalled();
  expect(window.location.search).toBe("?platform=ios");
  expect(window.location.hash).toBe("#preview");
  expect(window.history.state).toEqual({ editor: "state" });
});

it("does nothing until the bootstrap hands over a job", () => {
  vi.stubGlobal("fetch", vi.fn());
  renderHook(() => useAiHistoryResume({ ...createOptions(), jobId: null }));
  expect(fetch).not.toHaveBeenCalled();
});

it.each([
  ["the job was deleted", () => vi.fn().mockResolvedValue(detail({ cleanupState: "deleted" }))],
  ["the network fails", () => vi.fn().mockRejectedValue(new Error("offline"))],
])("reports a failure without applying anything when %s, and keeps the address for another try", async (_name, createFetch) => {
  vi.stubGlobal("fetch", createFetch());
  const options = createOptions();
  renderHook(() => useAiHistoryResume(options));
  await waitFor(() => expect(options.onFailed).toHaveBeenCalledOnce());
  expect(options.apply).not.toHaveBeenCalled();
  expect(options.onLoaded).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();
  expect(window.location.search).toBe("?aiJob=engine&platform=ios");
});

it("treats a rejected apply as a failure, but an autosave failure as opened", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => detail()));
  const rejected = createOptions();
  rejected.apply.mockResolvedValue({ ok: false, reason: "import" });
  renderHook(() => useAiHistoryResume(rejected));
  await waitFor(() => expect(rejected.onFailed).toHaveBeenCalledOnce());
  expect(rejected.onLoaded).not.toHaveBeenCalled();

  const unsaved = createOptions();
  unsaved.apply.mockResolvedValue({ ok: false, reason: "autosave", applied: true });
  renderHook(() => useAiHistoryResume(unsaved));
  await waitFor(() => expect(unsaved.onLoaded).toHaveBeenCalledOnce());
  expect(unsaved.onFailed).not.toHaveBeenCalled();
});

it("retries the same job in place", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(detail()));
  const options = createOptions();
  const { result } = renderHook(() => useAiHistoryResume(options));
  await waitFor(() => expect(options.onFailed).toHaveBeenCalledOnce());
  act(() => result.current());
  await waitFor(() => expect(options.onLoaded).toHaveBeenCalledOnce());
});

it("does not report anything after the editor is left", async () => {
  let resolveFetch!: (value: Response) => void;
  vi.stubGlobal("fetch", vi.fn().mockImplementation(() => new Promise<Response>(resolve => { resolveFetch = resolve; })));
  const options = createOptions();
  const { unmount } = renderHook(() => useAiHistoryResume(options));
  unmount();
  resolveFetch(detail());
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(options.apply).not.toHaveBeenCalled();
  expect(options.onFailed).not.toHaveBeenCalled();
});

it("starts the manifest without waiting for the detail response, and fetches no files before it", async () => {
  let resolveDetail!: (value: Response) => void;
  vi.stubGlobal("fetch", vi.fn().mockImplementation(() => new Promise<Response>(resolve => { resolveDetail = resolve; })));
  renderHook(() => useAiHistoryResume({ ...createOptions(), platform: "android" }));
  await waitFor(() => expect(manifestRequest).toHaveBeenCalledWith("engine", expect.objectContaining({ priorityPlatform: "android" })));
  expect(download).not.toHaveBeenCalled();
  resolveDetail(detail());
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
});
