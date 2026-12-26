// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { autosaveDebounceMs, useEditorAutosave, type AutosaveArm } from "@/components/project/hooks/useEditorAutosave";
import type { EditorAutosaveInput } from "@/lib/theme/project/autosaveDraft";

const mocks = vi.hoisted(() => ({
  clearAutosaveDraft: vi.fn(),
  trackAnalyticsEvent: vi.fn(),
  writeAutosaveDraft: vi.fn(),
}));

vi.mock("@/lib/theme/project/autosaveDraft", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/theme/project/autosaveDraft")>();
  return {
    ...actual,
    clearAutosaveDraft: mocks.clearAutosaveDraft,
    writeAutosaveDraft: mocks.writeAutosaveDraft,
  };
});

vi.mock("@/lib/analytics/ga4", () => ({
  trackAnalyticsEvent: mocks.trackAnalyticsEvent,
}));

const armed: AutosaveArm = { state: "armed", expectedUpdatedAt: null };
const snapshot = { mode: "user" } as EditorAutosaveInput;

function renderAutosave(signature = "baseline") {
  return renderHook(
    ({ draftSignature }) =>
      useEditorAutosave({
        arm: armed,
        mode: "user",
        draftSignature,
        getSnapshot: () => snapshot,
      }),
    { initialProps: { draftSignature: signature } },
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  mocks.clearAutosaveDraft.mockReset().mockResolvedValue("cleared");
  mocks.trackAnalyticsEvent.mockReset();
  mocks.writeAutosaveDraft.mockReset().mockResolvedValue({
    status: "saved",
    record: { updatedAt: 1234 },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useEditorAutosave.flushAutosave", () => {
  it("pending debounce를 취소하고 최신 snapshot을 즉시 저장한다", async () => {
    const { result, rerender } = renderAutosave();
    rerender({ draftSignature: "changed" });

    let outcome: Awaited<ReturnType<typeof result.current.flushAutosave>> | undefined;
    await act(async () => {
      outcome = await result.current.flushAutosave();
    });

    expect(outcome).toBe("saved");
    expect(mocks.writeAutosaveDraft).toHaveBeenCalledTimes(1);
    expect(mocks.writeAutosaveDraft).toHaveBeenCalledWith(snapshot, null);
    expect(result.current.status).toBe("saved");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("현재 signature가 이미 저장 기준선이면 쓰지 않는다", async () => {
    const { result } = renderAutosave();

    let outcome: Awaited<ReturnType<typeof result.current.flushAutosave>> | undefined;
    await act(async () => {
      outcome = await result.current.flushAutosave();
    });

    expect(outcome).toBe("unchanged");
    expect(mocks.writeAutosaveDraft).not.toHaveBeenCalled();
  });

  it("저장 실패를 호출자에게 반환해 이동을 보류할 수 있게 한다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.writeAutosaveDraft.mockRejectedValueOnce(new Error("storage unavailable"));
    const { result, rerender } = renderAutosave();
    rerender({ draftSignature: "changed" });

    let outcome: Awaited<ReturnType<typeof result.current.flushAutosave>> | undefined;
    await act(async () => {
      outcome = await result.current.flushAutosave();
    });

    expect(outcome).toBe("failed");
    expect(result.current.status).toBe("error");
  });

  it("stale write 뒤에는 추가 쓰기를 멈추고 conflict를 반환한다", async () => {
    mocks.writeAutosaveDraft.mockResolvedValueOnce({ status: "stale" });
    const { result, rerender } = renderAutosave();
    rerender({ draftSignature: "changed" });

    let first: Awaited<ReturnType<typeof result.current.flushAutosave>> | undefined;
    await act(async () => {
      first = await result.current.flushAutosave();
    });
    const second = await result.current.flushAutosave();

    expect(first).toBe("conflict");
    expect(second).toBe("conflict");
    expect(mocks.writeAutosaveDraft).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("conflict");
  });
});

describe("useEditorAutosave.rebaseAutosave", () => {
  const render = () => renderHook(
    ({ draftSignature }) => useEditorAutosave({ arm: { state: "armed", expectedUpdatedAt: 77 }, mode: "user", draftSignature, getSnapshot: () => snapshot }),
    { initialProps: { draftSignature: "failed-start" } },
  );

  it("새 시작 상태로 바꿔도 기존 레코드를 지우거나 덮어쓰지 않고, 첫 편집에서 기존 기준 시각으로 교체한다", async () => {
    const { result, rerender } = render();
    // 초안 교체와 기준선 이동은 한 배치에서 일어난다. 렌더된 새 서명이 기준선이어야 한다.
    act(() => { result.current.rebaseAutosave(); rerender({ draftSignature: "default" }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(autosaveDebounceMs * 2); });
    expect(mocks.clearAutosaveDraft).not.toHaveBeenCalled();
    expect(mocks.writeAutosaveDraft).not.toHaveBeenCalled();
    expect(await result.current.flushAutosave()).toBe("unchanged");

    rerender({ draftSignature: "first-edit" });
    await act(async () => { await vi.advanceTimersByTimeAsync(autosaveDebounceMs); });
    expect(mocks.writeAutosaveDraft).toHaveBeenCalledExactlyOnceWith(snapshot, 77, { startsNewWork: true });

    // 교체는 한 번뿐이다. 이후에는 방금 쓴 레코드를 이어 쓴다.
    rerender({ draftSignature: "second-edit" });
    await act(async () => { await vi.advanceTimersByTimeAsync(autosaveDebounceMs); });
    expect(mocks.writeAutosaveDraft).toHaveBeenLastCalledWith(snapshot, 1234);
  });

  it("초안 서명이 그대로여도 다음 편집은 저장한다", async () => {
    const { result, rerender } = render();
    act(() => result.current.rebaseAutosave());
    rerender({ draftSignature: "first-edit" });
    await act(async () => { await vi.advanceTimersByTimeAsync(autosaveDebounceMs); });
    expect(mocks.writeAutosaveDraft).toHaveBeenCalledExactlyOnceWith(snapshot, 77, { startsNewWork: true });
  });
});

describe("useEditorAutosave.settled", () => {
  it("저장이 끝난 초안에서만 참이다", async () => {
    const { result, rerender } = renderAutosave();
    expect(result.current.settled).toBe(true);
    rerender({ draftSignature: "changed" });
    expect(result.current.settled).toBe(false);
    await act(async () => { await result.current.flushAutosave(); });
    expect(result.current.settled).toBe(true);
    rerender({ draftSignature: "changed again" });
    expect(result.current.settled).toBe(false);
  });

  it("저장에 실패하거나 다른 탭과 충돌하면 거짓이다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.writeAutosaveDraft.mockRejectedValueOnce(new Error("quota"));
    const failed = renderAutosave();
    failed.rerender({ draftSignature: "changed" });
    await act(async () => { await failed.result.current.flushAutosave(); });
    expect(failed.result.current.settled).toBe(false);

    mocks.writeAutosaveDraft.mockResolvedValueOnce({ status: "stale" });
    const stale = renderAutosave();
    stale.rerender({ draftSignature: "changed" });
    await act(async () => { await stale.result.current.flushAutosave(); });
    stale.rerender({ draftSignature: "baseline" });
    expect(stale.result.current.settled).toBe(false);
  });
});

describe("useEditorAutosave 쓰는 중 되돌리기", () => {
  /** 저장소에 남는 값을 흉내 낸다. 쓰기는 `finish`를 부를 때 끝난다. */
  function renderWithStore() {
    const store = { record: "A" };
    const finishers: (() => void)[] = [];
    let updatedAt = 1;
    mocks.writeAutosaveDraft.mockImplementation((input: { value: string }) => new Promise((resolve) => {
      finishers.push(() => { store.record = input.value; resolve({ status: "saved", record: { updatedAt: ++updatedAt } }); });
    }));
    const view = renderHook(({ value }) => useEditorAutosave({ arm: armed, mode: "user", draftSignature: value, getSnapshot: () => ({ mode: "user", value }) as unknown as EditorAutosaveInput }), { initialProps: { value: "A" } });
    const finish = async () => { await act(async () => { finishers.shift()!(); }); };
    return { ...view, store, finish, finishers };
  }

  it("A→B를 쓰는 중 A로 돌아오면 저장된 것으로 보지 않고, flush가 A를 최종으로 남긴다", async () => {
    const { result, rerender, store, finish } = renderWithStore();
    rerender({ value: "B" });
    await act(async () => { void result.current.flushAutosave(); });
    rerender({ value: "A" });
    expect(result.current.settled).toBe(false);
    expect(result.current.isSettled()).toBe(false);

    let outcome: string | undefined;
    await act(async () => { void result.current.flushAutosave().then((value) => { outcome = value; }); });
    expect(outcome).toBeUndefined();
    await finish();
    expect(store.record).toBe("B");
    expect(result.current.isSettled()).toBe(false);
    await finish();
    expect(outcome).toBe("saved");
    expect(store.record).toBe("A");
    expect(result.current.settled).toBe(true);
    expect(result.current.isSettled()).toBe(true);
  });

  it("flush하지 않아도 debounce 뒤에 A를 다시 저장한다", async () => {
    const { result, rerender, store, finish } = renderWithStore();
    rerender({ value: "B" });
    await act(async () => { vi.advanceTimersByTime(autosaveDebounceMs); });
    rerender({ value: "A" });
    await finish();
    expect(result.current.settled).toBe(false);
    await act(async () => { vi.advanceTimersByTime(autosaveDebounceMs); });
    await finish();
    expect(store.record).toBe("A");
    expect(result.current.settled).toBe(true);
  });

  it("쓰는 중 초안을 정리하면 늦게 끝난 저장이 기준선을 되돌리거나 레코드를 되살리지 않는다", async () => {
    const { result, rerender, finish, finishers } = renderWithStore();
    rerender({ value: "B" });
    await act(async () => { void result.current.flushAutosave(); });
    rerender({ value: "C" });
    act(() => result.current.resetAutosave());
    await finish();
    expect(mocks.clearAutosaveDraft).toHaveBeenCalledOnce();
    expect(result.current).toMatchObject({ settled: true, status: "idle", lastSavedAt: null });
    await act(async () => { vi.advanceTimersByTime(autosaveDebounceMs * 2); });
    expect(finishers).toHaveLength(0);
    expect(mocks.writeAutosaveDraft).toHaveBeenCalledOnce();

    rerender({ value: "D" });
    await act(async () => { vi.advanceTimersByTime(autosaveDebounceMs); });
    expect(mocks.writeAutosaveDraft).toHaveBeenLastCalledWith(expect.objectContaining({ value: "D" }), null);
  });
});

describe("useEditorAutosave.resetAutosave와 다른 탭의 레코드", () => {
  /** 다른 탭과 함께 쓰는 저장소. `updatedAt`이 기대와 다르면 실제 저장소처럼 stale이다. */
  function renderWithSharedStore() {
    const store: { record: { value: string; updatedAt: number } | null } = { record: null };
    let clock = 0;
    let release: (() => void) | null = null;
    const put = (value: string) => (store.record = { value, updatedAt: ++clock });
    const isStale = (expected: number | null) => store.record !== null && store.record.updatedAt !== expected;
    mocks.writeAutosaveDraft.mockImplementation(async (input: { value: string }, expected: number | null) => {
      if (input.value === "B") await new Promise<void>((resolve) => { release = resolve; });
      return isStale(expected) ? { status: "stale" } : { status: "saved", record: put(input.value) };
    });
    mocks.clearAutosaveDraft.mockImplementation(async (_mode: string, condition?: { expectedUpdatedAt: number | null }) => {
      if (condition && isStale(condition.expectedUpdatedAt)) return "stale";
      store.record = null;
      return "cleared";
    });
    const view = renderHook(({ value }) => useEditorAutosave({ arm: armed, mode: "user", draftSignature: value, getSnapshot: () => ({ mode: "user", value }) as unknown as EditorAutosaveInput }), { initialProps: { value: "A" } });
    const startSavingB = async () => {
      view.rerender({ value: "B" });
      await act(async () => { void view.result.current.flushAutosave(); });
    };
    const finishB = async () => { await act(async () => { release!(); }); };
    const debounce = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(autosaveDebounceMs); }); };
    return { ...view, store, put, startSavingB, finishB, debounce };
  }

  it("정리한 뒤 늦게 끝난 저장이 충돌하면 다른 탭의 레코드를 남기고, 멈춘 사실을 계속 알린다", async () => {
    const { result, rerender, store, put, startSavingB, finishB, debounce } = renderWithSharedStore();
    await startSavingB();
    const other = put("다른 탭");
    act(() => result.current.resetAutosave());
    await finishB();

    expect(store.record).toBe(other);
    expect(result.current).toMatchObject({ status: "conflict", settled: false, message: expect.stringContaining("다른 탭") });
    expect(result.current.isSettled()).toBe(false);

    rerender({ value: "C" });
    await debounce();
    expect(await result.current.flushAutosave()).toBe("conflict");
    expect(result.current.status).toBe("conflict");
    expect(store.record).toBe(other);
  });

  it("쓰는 중인 저장이 없어도 다른 탭이 가져간 레코드는 지우지 않고 충돌로 알린다", async () => {
    const { result, store, put } = renderWithSharedStore();
    const other = put("다른 탭");
    await act(async () => { result.current.resetAutosave(); });
    expect(store.record).toBe(other);
    expect(result.current).toMatchObject({ status: "conflict", settled: false });
  });

  it("충돌한 레코드가 사라진 뒤 정리하면 저장이 되살아나고, 정리하는 사이의 편집도 저장한다", async () => {
    const { result, rerender, store, put, startSavingB, finishB, debounce } = renderWithSharedStore();
    await startSavingB();
    put("다른 탭");
    await finishB();
    expect(result.current.status).toBe("conflict");

    store.record = null;
    let finishClear!: () => void;
    mocks.clearAutosaveDraft.mockImplementationOnce(() => new Promise((resolve) => { finishClear = () => resolve("cleared"); }));
    await act(async () => { result.current.resetAutosave(); });
    expect(result.current.status).toBe("conflict");
    rerender({ value: "C" });
    await act(async () => { finishClear(); });
    expect(result.current).toMatchObject({ status: "idle", message: null });
    await debounce();
    expect(store.record).toMatchObject({ value: "C" });
    expect(result.current).toMatchObject({ status: "saved", settled: true });
  });

  it("이 탭의 저장이 늦게 성공하면 그 레코드까지 정리한다", async () => {
    const { result, store, startSavingB, finishB } = renderWithSharedStore();
    await startSavingB();
    act(() => result.current.resetAutosave());
    await finishB();
    expect(store.record).toBeNull();
    expect(result.current).toMatchObject({ status: "idle", settled: true, lastSavedAt: null });
  });
});
