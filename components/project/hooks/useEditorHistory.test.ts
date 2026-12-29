// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDraftUndo } from "@/components/project/hooks/useDraftUndo";
import { useEditorHistory, useEditorHistoryShortcuts } from "@/components/project/hooks/useEditorHistory";
import { useEditorNotice } from "@/components/project/hooks/useEditorNotice";
import { useThemeDraft } from "@/components/project/hooks/useThemeDraft";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import type { DraftCommandContext } from "@/lib/theme/project/draftCommands";
import { createEmptyRoleDraft, type RoleDraft } from "@/lib/theme/role/projection";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";

const slots = getThemeSlots("android");
const template = getThemeTemplate("basic");
const title = slots.find((slot) => slot.role === "main_title_color")!;
const tab = slots.find((slot) => slot.role === "tab_background")!;
const ctx: DraftCommandContext = { slots, templateId: "basic", template, platform: "android", now: 1 };

afterEach(() => { vi.useRealTimers(); });

function setup() {
  const blocked = { current: false };
  const role = { current: undefined as RoleDraft | undefined };
  const ai = { current: undefined as AiProjectState | undefined };
  const view = renderHook(() => {
    const store = useThemeDraft(createInitialThemeDraft("android", "basic"));
    const [restores, setRestores] = useState(0);
    const history = useEditorHistory({
      getDraft: store.getDraft, replaceDraft: store.replaceDraft,
      getRoleDraft: () => role.current, seedRoleDraft: (next) => { role.current = next; },
      getAiProject: () => ai.current, changeAiProject: (next) => { ai.current = next; },
      isBlocked: () => blocked.current, onRestored: () => setRestores((count) => count + 1),
    });
    const { notice, setNotice, announce, undoRef, clearAutoColorUndo } = useEditorNotice("same");
    const runWithUndo = useDraftUndo({ getDraft: store.getDraft, replaceDraft: store.replaceDraft, setNotice, undoRef, clearAutoColorUndo, announce, onRestored: vi.fn(), history });
    const setColor = (slotId: string, value: string, key?: string) => history.record(() => store.runCommand({ type: "set-color", slotId, value }, ctx), key);
    return { ...store, history, notice, runWithUndo, setColor, restores };
  });
  return { ...view, blocked, role, ai };
}

describe("useEditorHistory", () => {
  it("이전/다음으로 편집을 차례대로 오간다", () => {
    const { result } = setup();
    const initial = result.current.draft;
    act(() => { result.current.setColor(title.id, "#111111"); });
    act(() => { result.current.setColor(tab.id, "#222222"); });
    const final = result.current.draft;
    act(() => { result.current.history.undo(); });
    expect(result.current.draft.colors[tab.id]).toBeUndefined();
    expect(result.current.draft.colors[title.id]).toBe("#111111");
    act(() => { result.current.history.undo(); });
    expect(result.current.draft).toEqual(initial);
    expect(result.current.history.canUndo).toBe(false);
    act(() => { result.current.history.redo(); });
    act(() => { result.current.history.redo(); });
    expect(result.current.draft).toEqual(final);
    expect(result.current.history.canRedo).toBe(false);
  });

  it("새 편집을 하면 다음 단계를 버린다", () => {
    const { result } = setup();
    act(() => { result.current.setColor(title.id, "#111111"); });
    act(() => { result.current.history.undo(); });
    act(() => { result.current.setColor(tab.id, "#222222"); });
    expect(result.current.history.canRedo).toBe(false);
  });

  it("색 끌기처럼 잇단 같은 입력은 한 단계가 되고, 시간이 지나면 새 단계가 된다", () => {
    vi.useFakeTimers();
    const { result } = setup();
    for (const value of ["#100000", "#200000", "#300000"]) act(() => { result.current.setColor(title.id, value, "color"); });
    act(() => { vi.advanceTimersByTime(2000); });
    act(() => { result.current.setColor(title.id, "#400000", "color"); });
    act(() => { result.current.history.undo(); });
    expect(result.current.draft.colors[title.id]).toBe("#300000");
    act(() => { result.current.history.undo(); });
    expect(result.current.draft.colors[title.id]).toBeUndefined();
  });

  it("기록 뒤에 따라온 파생 변화도 같은 단계로 되돌린다", () => {
    const { result } = setup();
    act(() => { result.current.setColor(title.id, "#111111"); });
    act(() => { result.current.setColors((colors) => ({ ...colors, [tab.id]: "#ABCDEF" })); });
    act(() => { result.current.history.undo(); });
    expect(result.current.draft.colors[tab.id]).toBeUndefined();
  });

  it("막힌 동안에는 되돌리지 않고, 바뀐 것이 없으면 기록하지 않는다", () => {
    const { result, blocked } = setup();
    act(() => { result.current.history.record(() => {}); });
    expect(result.current.history.canUndo).toBe(false);
    act(() => { result.current.setColor(title.id, "#111111"); });
    blocked.current = true;
    act(() => { result.current.history.undo(); });
    expect(result.current.draft.colors[title.id]).toBe("#111111");
  });

  it("AI 적용처럼 정본·AI 상태를 함께 바꾼 단계는 셋 다 되돌리고 대화는 남긴다", () => {
    const { result, role, ai } = setup();
    const before = createEmptyRoleDraft();
    role.current = before;
    const project: AiProjectState = { schema: 1, jobId: "job", appliedRevision: 1, baseline: { a: "1" }, appliedAt: "1", thread: [] };
    ai.current = project;
    const after = { ...createEmptyRoleDraft(), themeMode: "dark" as const };
    act(() => {
      const commit = result.current.history.begin();
      role.current = after;
      result.current.replaceDraft({ ...result.current.getDraft(), themeMode: "dark", colorSeeds: { accent: "#123456" } });
      ai.current = { ...project, appliedRevision: 2, baseline: { a: "2" } };
      commit();
    });
    ai.current = { ...ai.current!, thread: [{ id: "t", kind: "user", text: "새 말", at: "" }] };
    act(() => { result.current.history.undo(); });
    expect(role.current).toBe(before);
    expect(result.current.draft.themeMode).toBeUndefined();
    expect(result.current.draft.colorSeeds).toBeUndefined();
    expect(ai.current).toMatchObject({ appliedRevision: 1, baseline: { a: "1" }, thread: [{ id: "t" }] });
    act(() => { result.current.history.redo(); });
    expect(role.current).toBe(after);
    expect(result.current.draft.themeMode).toBe("dark");
    expect(ai.current).toMatchObject({ appliedRevision: 2, baseline: { a: "2" } });
  });

  it("알림의 실행 취소는 히스토리 한 칸을 되돌려 다음으로 다시 살릴 수 있다", () => {
    const { result } = setup();
    act(() => { result.current.runWithUndo("바꿨어요", () => { result.current.runCommand({ type: "set-color", slotId: title.id, value: "#111111" }, ctx); result.current.runCommand({ type: "set-color", slotId: tab.id, value: "#222222" }, ctx); }); });
    act(() => { result.current.notice!.action!.onAct(); });
    expect(result.current.draft.colors).toEqual({});
    act(() => { result.current.history.redo(); });
    expect(result.current.draft.colors).toMatchObject({ [title.id]: "#111111", [tab.id]: "#222222" });
  });
});

describe("useEditorHistoryShortcuts", () => {
  const press = (target: Element | Window, init: KeyboardEventInit) => {
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it("Ctrl/Cmd+Z, Ctrl+Shift+Z, Ctrl+Y를 받고 글 입력 칸은 가로채지 않는다", () => {
    const undo = vi.fn(() => true), redo = vi.fn(() => true);
    const { unmount } = renderHook(() => useEditorHistoryShortcuts(undo, redo));
    expect(press(window, { key: "z", ctrlKey: true })).toBe(true);
    press(window, { key: "z", metaKey: true });
    press(window, { key: "Z", ctrlKey: true, shiftKey: true });
    press(window, { key: "z", metaKey: true, shiftKey: true });
    press(window, { key: "y", ctrlKey: true });
    press(window, { key: "ㅋ", code: "KeyZ", ctrlKey: true });
    expect([undo.mock.calls.length, redo.mock.calls.length]).toEqual([3, 3]);

    const fields = [document.createElement("textarea"), document.createElement("input")];
    for (const field of fields) {
      document.body.append(field);
      expect(press(field, { key: "z", ctrlKey: true })).toBe(false);
      field.remove();
    }
    const range = Object.assign(document.createElement("input"), { type: "range" });
    document.body.append(range);
    expect(press(range, { key: "z", ctrlKey: true })).toBe(true);
    range.remove();
    expect(undo).toHaveBeenCalledTimes(4);
    unmount();
  });
});
