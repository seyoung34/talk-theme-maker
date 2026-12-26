// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEditorExitGuard } from "@/components/project/hooks/useEditorExitGuard";

type Options = Parameters<typeof useEditorExitGuard>[0];
const back = vi.fn();

/** `saved`가 참이면 처음부터 저장된 초안이다. `flush`가 끝나면 그때까지의 편집이 저장된다. */
function setup({ saved = false, flush, ...patch }: Partial<Options> & { saved?: boolean; flush?: () => Promise<string> } = {}) {
  const router = { replace: vi.fn() };
  const draft = { settled: saved };
  const flushAutosave = vi.fn(async () => {
    const outcome = await (flush?.() ?? Promise.resolve("saved"));
    if (outcome === "saved") draft.settled = true;
    return outcome;
  });
  const initialProps: Options = {
    router: router as unknown as Options["router"],
    exitDestination: "/template",
    forceConfirm: false,
    isAutosaveSettled: () => draft.settled,
    flushAutosave,
    blockWhileMaterializationPending: vi.fn(() => false),
    hasPendingMaterializationReads: vi.fn(() => false),
    ...patch,
  };
  const { result, rerender } = renderHook((options: Options) => useEditorExitGuard(options), { initialProps });
  const update = (next: Partial<Options>) => rerender({ ...initialProps, ...next });
  const popstate = async () => { await act(async () => { window.dispatchEvent(new PopStateEvent("popstate")); }); };
  const requestExit = async () => { await act(async () => { result.current.requestExit(); }); };
  return { result, options: initialProps, draft, flushAutosave, router, popstate, requestExit, update };
}

/** 원하는 때에 끝나는 저장. */
function deferredFlush() {
  const finishers: ((outcome: string) => void)[] = [];
  const flush = () => new Promise<string>((resolve) => { finishers.push(resolve); });
  const finish = async (outcome: string, meanwhile?: () => void) => {
    await act(async () => { finishers.shift()!(outcome); await Promise.resolve(); await Promise.resolve(); meanwhile?.(); });
  };
  return { flush, finish };
}

beforeEach(() => { back.mockReset(); vi.spyOn(window.history, "back").mockImplementation(back); });
afterEach(() => { vi.restoreAllMocks(); });

describe("편집 종료 가드", () => {
  it("저장이 끝났으면 묻지도 다시 저장하지도 않고 나간다", async () => {
    const { result, options, requestExit } = setup({ saved: true });
    await requestExit();
    expect(back).toHaveBeenCalledOnce();
    expect(options.flushAutosave).not.toHaveBeenCalled();
    expect(result.current.exitConfirmOpen).toBe(false);
  });

  it("저장 전이면 저장하고 묻지 않고 나간다", async () => {
    const { result, flushAutosave, requestExit } = setup();
    await requestExit();
    expect(flushAutosave).toHaveBeenCalledOnce();
    expect(back).toHaveBeenCalledOnce();
    expect(result.current.exitConfirmOpen).toBe(false);
  });

  it.each(["failed", "conflict", "unavailable"])("저장 결과가 %s이면 나가지 않고 알린다", async (outcome) => {
    const { result, requestExit } = setup({ flush: async () => outcome });
    await requestExit();
    expect(back).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ exitConfirmOpen: true, exitSaveState: "error" });
  });

  it("저장이 예외로 끝나도 나가지 않고 알린다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result, requestExit } = setup({ flush: async () => { throw new Error("quota"); } });
    await requestExit();
    expect(back).not.toHaveBeenCalled();
    expect(result.current.exitSaveState).toBe("error");
  });

  it("내보내는 중이거나 관리자 편집이면 저장됐어도 먼저 묻는다", async () => {
    const { result, options, requestExit } = setup({ forceConfirm: true, saved: true });
    await requestExit();
    expect(options.flushAutosave).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ exitConfirmOpen: true, exitSaveState: "idle" });
  });

  it("이미지를 준비하는 동안에는 나가지 않는다", async () => {
    const block = vi.fn(() => true);
    const { options, popstate, requestExit, router } = setup({ saved: true, blockWhileMaterializationPending: block, hasPendingMaterializationReads: () => true });
    await requestExit();
    await popstate();
    expect(block).toHaveBeenCalledTimes(2);
    expect(back).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(options.flushAutosave).not.toHaveBeenCalled();
  });

  it("뒤로가기도 저장됐으면 바로, 아니면 저장한 뒤 나간다", async () => {
    const settled = setup({ saved: true });
    await settled.popstate();
    expect(settled.router.replace).toHaveBeenCalledWith("/template");

    const dirty = setup();
    await dirty.popstate();
    expect(dirty.options.flushAutosave).toHaveBeenCalled();
    expect(back).toHaveBeenCalledOnce();
    expect(dirty.result.current.exitConfirmOpen).toBe(false);
  });

  it("저장하는 동안 다시 눌러도 한 번만 처리한다", async () => {
    const { flush, finish } = deferredFlush();
    const { flushAutosave, requestExit } = setup({ flush });
    await requestExit();
    await requestExit();
    expect(flushAutosave).toHaveBeenCalledOnce();
    await finish("saved");
    expect(back).toHaveBeenCalledOnce();
  });
});

describe("저장을 기다리는 동안 상태가 바뀌면", () => {
  it("첫 저장 중에 들어온 편집은 한 번 더 저장하고 나간다", async () => {
    const { flush, finish } = deferredFlush();
    const { draft, flushAutosave, requestExit } = setup({ flush });
    await requestExit();
    await finish("saved", () => { draft.settled = false; });
    expect(back).not.toHaveBeenCalled();
    expect(flushAutosave).toHaveBeenCalledTimes(2);
    await finish("saved");
    expect(back).toHaveBeenCalledOnce();
  });

  it("두 번째 저장 중에도 편집이 이어지면 나가지 않고 묻는다", async () => {
    const { flush, finish } = deferredFlush();
    const { result, draft, requestExit } = setup({ flush });
    await requestExit();
    await finish("saved", () => { draft.settled = false; });
    await finish("saved", () => { draft.settled = false; });
    expect(back).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ exitConfirmOpen: true, exitSaveState: "idle" });
  });

  it("내보내기가 시작되면 나가지 않고 묻는다", async () => {
    const { flush, finish } = deferredFlush();
    const { result, requestExit, update } = setup({ flush });
    await requestExit();
    update({ forceConfirm: true });
    await finish("saved");
    expect(back).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ exitConfirmOpen: true, exitSaveState: "idle" });
  });

  it("이미지 준비가 시작되면 나가지 않는다", async () => {
    const { flush, finish } = deferredFlush();
    const { requestExit, update } = setup({ flush });
    await requestExit();
    update({ blockWhileMaterializationPending: () => true });
    await finish("saved");
    expect(back).not.toHaveBeenCalled();
  });

  it("뒤로가기가 처리되는 사이의 새 편집은 가드를 되살려 저장한 뒤에 나간다", async () => {
    const { flush, finish } = deferredFlush();
    const { draft, flushAutosave, popstate, requestExit, router } = setup({ saved: true, flush });
    await requestExit();
    draft.settled = false;
    await popstate();
    expect(router.replace).not.toHaveBeenCalled();
    expect(flushAutosave).toHaveBeenCalledOnce();
    await finish("saved");
    await popstate();
    expect(router.replace).toHaveBeenCalledWith("/template");
  });

  it("확인창에서 종료를 눌러도, 저장하는 사이 시작된 내보내기는 다시 묻는다", async () => {
    const outcomes = ["failed"];
    const { flush, finish } = deferredFlush();
    const { result, requestExit, update } = setup({ flush: () => outcomes.length ? Promise.resolve(outcomes.shift()!) : flush() });
    await requestExit();
    expect(result.current.exitSaveState).toBe("error");
    await act(async () => { void result.current.confirmExit(); });
    update({ forceConfirm: true });
    await finish("saved");
    expect(back).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ exitConfirmOpen: true, exitSaveState: "idle" });

    // 내보내는 중임을 보고 다시 누르면 나간다.
    await act(async () => { await result.current.confirmExit(); });
    expect(back).toHaveBeenCalledOnce();
  });
});
