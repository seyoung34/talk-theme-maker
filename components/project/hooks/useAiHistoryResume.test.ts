// @vitest-environment happy-dom
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
// `download`는 상세 확인을 통과한 뒤의 파일 다운로드, `manifest`는 매니페스트 요청을 센다.
const { download, manifest: manifestRequest } = vi.hoisted(() => ({ download: vi.fn(), manifest: vi.fn() }));
vi.mock("@/lib/theme/engineResult/client", () => ({ downloadAiJobResult: async (id: string, options: { beforeFiles?: () => Promise<unknown> }) => { manifestRequest(id, options); await options.beforeFiles?.(); return download(id, options); } }));
import { useAiHistoryResume } from "./useAiHistoryResume";
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState({},"","/"); vi.clearAllMocks(); });
it("restores server concept and user thread through the existing apply path", async () => {
  window.history.replaceState({ editor:"state" },"","/edit?aiJob=engine&platform=ios#preview");
  const thread = [{ id:"r1",at:"2026-12-19T00:00:00Z",kind:"user",text:"배경 수정" }];
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({ engineJobId:"engine",concept:"처음 요청",thread })));
  const manifest = { revision:3 }; const files = new Map();
  download.mockResolvedValue({ manifest,files });
  const apply = vi.fn().mockResolvedValue({ ok:true });
  renderHook(() => useAiHistoryResume({ ready:true,apply,notice:vi.fn() }));
  await waitFor(() => expect(apply).toHaveBeenCalledWith(manifest,files,{ prompt:"처음 요청",thread }));
  await waitFor(() => expect(window.location.search).toBe("?platform=ios"));
  expect(window.location.hash).toBe("#preview");
  expect(window.history.state).toEqual({ editor:"state" });
});
it("keeps the editor intact when the job was deleted", async () => {
  window.history.replaceState({},"","/edit?aiJob=engine");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({ engineJobId:"engine",cleanupState:"deleted" })));
  const apply = vi.fn(); const notice = vi.fn();
  renderHook(() => useAiHistoryResume({ ready:true,apply,notice }));
  await waitFor(() => expect(notice).toHaveBeenCalled());
  expect(apply).not.toHaveBeenCalled(); expect(download).not.toHaveBeenCalled();
  expect(window.location.search).toBe("");
});
it("removes the query after an apply warning or network failure", async () => {
  window.history.replaceState({},"","/edit?aiJob=engine&keep=1");
  vi.stubGlobal("fetch",vi.fn().mockRejectedValue(new Error("offline")));
  const notice = vi.fn();
  renderHook(() => useAiHistoryResume({ ready:true,apply:vi.fn(),notice }));
  await waitFor(() => expect(notice).toHaveBeenCalled());
  expect(window.location.search).toBe("?keep=1");
});
it("asks before replacing local edits and keeps them when cancelled", async () => {
  window.history.replaceState({},"","/edit?aiJob=engine-2");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({ engineJobId:"engine-2",concept:"새 요청",thread:[] })));
  const apply = vi.fn(); const notice = vi.fn();
  const confirmOverwrite = vi.fn().mockReturnValue(false);
  renderHook(() => useAiHistoryResume({ ready:true,apply,notice,hasLocalEdits:() => true,currentJobId:() => "other",confirmOverwrite }));
  await waitFor(() => expect(confirmOverwrite).toHaveBeenCalledOnce());
  await waitFor(() => expect(notice).toHaveBeenCalledWith("현재 로컬 편집 내용을 유지했어요."));
  expect(download).not.toHaveBeenCalled();
  expect(apply).not.toHaveBeenCalled();
  expect(window.location.search).toBe("");
});
it("downloads and applies when the user confirms replacing local edits", async () => {
  window.history.replaceState({},"","/edit?aiJob=engine-3");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({ engineJobId:"engine-3",concept:"새 요청",thread:[] })));
  const manifest = { revision:4 }; const files = new Map();
  download.mockResolvedValue({ manifest,files });
  const apply = vi.fn().mockResolvedValue({ ok:true });
  const confirmOverwrite = vi.fn().mockReturnValue(true);
  renderHook(() => useAiHistoryResume({ ready:true,apply,notice:vi.fn(),hasLocalEdits:() => true,currentJobId:() => "engine-3",confirmOverwrite }));
  await waitFor(() => expect(confirmOverwrite).toHaveBeenCalledOnce());
  await waitFor(() => expect(apply).toHaveBeenCalledWith(manifest,files,{ prompt:"새 요청",thread:[] }));
});
it("does not prompt confirm after the effect is cancelled", async () => {
  window.history.replaceState({},"","/edit?aiJob=engine-cancel");
  let resolveFetch!: (value: Response) => void;
  vi.stubGlobal("fetch",vi.fn().mockImplementation(() => new Promise<Response>(resolve => { resolveFetch = resolve; })));
  const confirmOverwrite = vi.fn().mockReturnValue(true);
  const { unmount } = renderHook(() => useAiHistoryResume({ ready:true,apply:vi.fn(),notice:vi.fn(),hasLocalEdits:() => true,confirmOverwrite }));
  unmount();
  resolveFetch(Response.json({ engineJobId:"engine-cancel",concept:"취소됨",thread:[] }));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(confirmOverwrite).not.toHaveBeenCalled();
});
it("starts the manifest without waiting for the detail response, and fetches no files before it", async () => {
  window.history.replaceState({},"","/edit?aiJob=parallel");
  let resolveDetail!: (value: Response) => void;
  vi.stubGlobal("fetch",vi.fn().mockImplementation(() => new Promise<Response>(resolve => { resolveDetail = resolve; })));
  download.mockResolvedValue({ manifest:{}, files:new Map() });
  renderHook(() => useAiHistoryResume({ ready:true,apply:vi.fn().mockResolvedValue({ ok:true }),notice:vi.fn(),platform:"android" }));
  await waitFor(() => expect(manifestRequest).toHaveBeenCalledWith("parallel", expect.objectContaining({ priorityPlatform:"android" })));
  expect(download).not.toHaveBeenCalled();
  resolveDetail(Response.json({ engineJobId:"parallel",concept:"x",thread:[] }));
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
});
