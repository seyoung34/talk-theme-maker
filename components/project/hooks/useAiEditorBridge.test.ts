// @vitest-environment happy-dom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useAiEditorBridge, type AiEditorBridgeOptions } from "./useAiEditorBridge";
import type { AiRevisionPhase, UseAiJobReturn } from "./useAiJob";
import { revisionSnapshot } from "@/lib/theme/engineResult/revisionSnapshot";
import { loadFixtureEngineResult } from "@/lib/theme/engineResult/client";
import type { ThemeDraft } from "@/lib/theme/project/draft";
const mock = vi.hoisted(() => ({ phase: { phase: "idle" } as AiRevisionPhase, clear: vi.fn(), notice: vi.fn(), message: null as string | null }));
vi.mock("./useAiJob", () => ({ useAiJob: () => ({ revisionPhase: mock.phase, clearRevision: mock.clear, notice: mock.message, setNotice: mock.notice, thread: [], progress: {}, resume: vi.fn() } as unknown as UseAiJobReturn) }));
afterEach(() => { mock.phase = { phase: "idle" }; mock.message = null; vi.clearAllMocks(); vi.unstubAllGlobals(); });
const options: AiEditorBridgeOptions = { platform: "android", projectScope: "p", loadReady: true, enabled: true, showAiSettings: true, roleDraftEnabled: true, viewportMode: "desktop", sidePanelOpen: false, mobileSheetMode: "edit", mobileSheetSnap: "collapsed", setMobileSheetMode: vi.fn(), setMobileSheetSnap: vi.fn(), requestDrawerOpen: vi.fn() };
const project = { schema: 1 as const, jobId: "bridge-p0", appliedRevision: 1, baseline: { chat_background: "saved" }, appliedAt: "2026-12-19T00:00:00Z", pendingRevisionId: "r", thread: [{ id: "t", at: "2026-12-19T00:00:00Z", kind: "user" as const, text: "처음 요청" }] };
it("clears the comparison preview when the mobile AI sheet collapses", () => {
  const mobile: AiEditorBridgeOptions = {
    ...options, viewportMode: "mobile", mobileSheetMode: "ai", mobileSheetSnap: "half",
  };
  const { result, rerender } = renderHook(useAiEditorBridge, { initialProps: mobile });
  const preview = {} as ThemeDraft;
  act(() => result.current.setAiPreview(preview));
  expect(result.current.aiPanelVisible).toBe(true);
  expect(result.current.aiPreview).toBe(preview);
  rerender({ ...mobile, mobileSheetSnap: "collapsed" });
  expect(result.current.aiPanelVisible).toBe(false);
  expect(result.current.aiPreview).toBeNull();
});

it("keeps paid staged recovery metadata and archives dismissed blobs", async () => {
 const hook = renderHook(() => useAiEditorBridge(options));
 act(() => hook.result.current.changeAiProject(project));
 const fixture = loadFixtureEngineResult();
 const staged = { ...fixture, jobId: project.jobId, since: 1, chargedCredits: 1, changedSlotIds: ["chat_background"], revision: { id: "r", state: "succeeded" as const, targets: [], preserved: [], createdAt: project.appliedAt, imageCalls: 1, failures: [], noticesKo: [], baseManifestRevision: 1 } };
 mock.phase = { phase: "staged", staged };
 hook.rerender();
 expect(hook.result.current.aiProject?.stagedRevisionId).toBe("r");
 expect(hook.result.current.aiProject?.pendingRevisionId).toBeUndefined();
 expect(hook.result.current.aiProject?.revisionCharges).toEqual({ r: 1 });
 await act(async () => { await hook.result.current.aiJob.dismissRevision(); });
 expect(hook.result.current.aiProject?.dismissedRevision?.slotIds).toEqual(["chat_background"]);
 expect(hook.result.current.aiProject?.stagedRevisionId).toBeUndefined();
 const saved = await revisionSnapshot<typeof staged>(project.jobId);
 expect(saved?.files.size).toBe(staged.files.size);
 expect(saved?.manifest).toEqual(staged.manifest);
 hook.unmount();
});
it("disables only AI revisions on 404 and preserves thread and baseline", async () => {
 const hook = renderHook(() => useAiEditorBridge(options));
 act(() => hook.result.current.changeAiProject(project));
 mock.phase = { phase: "failed", status: 404, message: "없어요" }; hook.rerender();
 await waitFor(() => expect(hook.result.current.aiProject?.revisionDisabled).toBe(true));
 expect(hook.result.current.aiProject?.thread).toEqual(project.thread);
 expect(hook.result.current.aiProject?.baseline).toEqual(project.baseline);
 expect(mock.notice).toHaveBeenCalled(); hook.unmount();
});


it("dismisses using metadata when IndexedDB is unavailable", async () => {
 vi.stubGlobal("indexedDB", undefined);
 const hook = renderHook(() => useAiEditorBridge(options));
 act(() => hook.result.current.changeAiProject(project));
 const fixture = loadFixtureEngineResult();
 mock.phase = { phase: "staged", staged: { ...fixture, jobId: project.jobId, since: 1, changedSlotIds: ["chat_background"], revision: { id: "fallback", state: "succeeded", targets: [], preserved: [], createdAt: project.appliedAt, imageCalls: 1, failures: [], noticesKo: [], baseManifestRevision: 1 } } };
 hook.rerender(); mock.clear.mockClear();
 await act(async () => { await hook.result.current.aiJob.dismissRevision(); });
 expect(mock.clear).toHaveBeenCalledOnce();
 expect(hook.result.current.aiProject?.dismissedRevision).toMatchObject({ id: "fallback", since: 1, slotIds: ["chat_background"] });
 expect(hook.result.current.aiProject?.stagedRevisionId).toBeUndefined();
 expect(hook.result.current.aiProject?.pendingRevisionId).toBeUndefined();
 expect(mock.notice).toHaveBeenCalledWith(expect.stringContaining("서버에서 결과를 불러와요"));
 hook.unmount();
});

it("forwards AI notices to the editor toast without replacing a persistent one", () => {
 const setNotice = vi.fn();
 mock.message = "적용했어요.";
 const hook = renderHook(() => useAiEditorBridge({ ...options, setNotice }));
 const update = setNotice.mock.calls[0][0];
 expect(update(null)).toEqual({ tone: "info", message: "적용했어요." });
 const persistent = { tone: "error" as const, message: "저장 실패", persistent: true };
 expect(update(persistent)).toBe(persistent);
 expect(mock.notice).toHaveBeenCalledWith(null);
 hook.unmount();
});
