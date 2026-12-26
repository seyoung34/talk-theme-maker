// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEditorExitGuard } from "@/components/project/hooks/useEditorExitGuard";

type Options = Parameters<typeof useEditorExitGuard>[0];
const back = vi.fn();

function setup(patch: Partial<Options> = {}) {
  const router = { replace: vi.fn() };
  const options: Options = {
    router: router as unknown as Options["router"],
    exitDestination: "/template",
    forceConfirm: false,
    autosaveSettled: false,
    hasUnsavedChanges: true,
    flushAutosave: vi.fn(async () => "saved"),
    blockWhileMaterializationPending: vi.fn(() => false),
    hasPendingMaterializationReads: vi.fn(() => false),
    ...patch,
  };
  const { result } = renderHook(() => useEditorExitGuard(options));
  const popstate = async () => { await act(async () => { window.dispatchEvent(new PopStateEvent("popstate")); }); };
  const requestExit = async () => { await act(async () => { result.current.requestExit(); }); };
  return { result, options, router, popstate, requestExit };
}

beforeEach(() => { back.mockReset(); vi.spyOn(window.history, "back").mockImplementation(back); });
afterEach(() => { vi.restoreAllMocks(); });

describe("편집 종료 가드", () => {
  it("저장이 끝났으면 묻지도 다시 저장하지도 않고 나간다", async () => {
    const { result, options, requestExit } = setup({ autosaveSettled: true });
    await requestExit();
    expect(back).toHaveBeenCalledOnce();
    expect(options.flushAutosave).not.toHaveBeenCalled();
    expect(result.current.exitConfirmOpen).toBe(false);
  });

  it("저장 전이면 저장하고 묻지 않고 나간다", async () => {
    const flushAutosave = vi.fn().mockResolvedValueOnce("saved").mockResolvedValueOnce("unchanged");
    const { result, requestExit } = setup({ flushAutosave });
    await requestExit();
    expect(flushAutosave).toHaveBeenCalledTimes(2);
    expect(back).toHaveBeenCalledOnce();
    expect(result.current.exitConfirmOpen).toBe(false);
  });

  it.each(["failed", "conflict", "unavailable"])("저장 결과가 %s이면 나가지 않고 알린다", async (outcome) => {
    const { result, requestExit } = setup({ flushAutosave: vi.fn(async () => outcome) });
    await requestExit();
    expect(back).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ exitConfirmOpen: true, exitSaveState: "error" });
  });

  it("저장이 예외로 끝나도 나가지 않고 알린다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result, requestExit } = setup({ flushAutosave: vi.fn(async () => { throw new Error("quota"); }) });
    await requestExit();
    expect(back).not.toHaveBeenCalled();
    expect(result.current.exitSaveState).toBe("error");
  });

  it("내보내는 중이거나 관리자 편집이면 저장됐어도 먼저 묻는다", async () => {
    const { result, options, requestExit } = setup({ forceConfirm: true, autosaveSettled: true });
    await requestExit();
    expect(options.flushAutosave).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ exitConfirmOpen: true, exitSaveState: "idle" });
  });

  it("이미지를 준비하는 동안에는 나가지 않는다", async () => {
    const block = vi.fn(() => true);
    const { options, popstate, requestExit, router } = setup({ autosaveSettled: true, blockWhileMaterializationPending: block, hasPendingMaterializationReads: () => true });
    await requestExit();
    await popstate();
    expect(block).toHaveBeenCalledTimes(2);
    expect(back).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(options.flushAutosave).not.toHaveBeenCalled();
  });

  it("뒤로가기도 저장됐으면 바로, 아니면 저장한 뒤 나간다", async () => {
    const settled = setup({ autosaveSettled: true });
    await settled.popstate();
    expect(settled.router.replace).toHaveBeenCalledWith("/template");

    const dirty = setup();
    await dirty.popstate();
    expect(dirty.options.flushAutosave).toHaveBeenCalled();
    expect(back).toHaveBeenCalledOnce();
    expect(dirty.result.current.exitConfirmOpen).toBe(false);
  });

  it("저장하는 동안 다시 눌러도 한 번만 처리한다", async () => {
    let finish!: (value: string) => void;
    const flushAutosave = vi.fn().mockReturnValueOnce(new Promise<string>((resolve) => { finish = resolve; })).mockResolvedValue("unchanged");
    const { requestExit } = setup({ flushAutosave });
    await requestExit();
    await requestExit();
    expect(flushAutosave).toHaveBeenCalledOnce();
    await act(async () => { finish("saved"); });
    expect(back).toHaveBeenCalledOnce();
  });
});
