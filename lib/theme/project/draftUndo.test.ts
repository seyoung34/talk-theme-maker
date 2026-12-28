import { describe, expect, it } from "vitest";
import { createEmptyThemeDraft, type ThemeDraft } from "./draft";
import { applyDraftUndo, createDraftUndo } from "./draftUndo";

const draftOf = (patch: Partial<ThemeDraft>): ThemeDraft => ({ ...createEmptyThemeDraft(), ...patch });

describe("명령 실행 취소", () => {
  it("이전 값과 없던 키를 복구하고 그 사이 다른 슬롯에서 한 편집은 유지한다", () => {
    const before = draftOf({ colors: { one: "#123456" }, candidateSelections: { one: "manual" } });
    const after = draftOf({ colors: { one: "#ABCDEF", two: "#FFFFFF" }, candidateSelections: { one: "auto", two: "auto" } });
    const undo = createDraftUndo(before, after)!;
    expect(undo.slotIds.sort()).toEqual(["one", "two"]);

    const restored = applyDraftUndo({ ...after, colors: { ...after.colors, other: "#000000" } }, undo);
    expect(restored.colors).toEqual({ one: "#123456", other: "#000000" });
    expect(restored.candidateSelections).toEqual({ one: "manual" });
  });

  it("업로드·말풍선 값·사용자 표시까지 명령 전과 같은 초안으로 돌아간다", () => {
    const file = new File(["x"], "x.png");
    const before = draftOf({ uploads: { a: [{ id: "up", file, source: "user" }] }, bubbleFlipX: { a: true } });
    const after = draftOf({ uploads: { a: [] }, setBy: { bubble_me_1: "user" }, bubbleBodyStyle: { me: { fill: "#123456" } } } as unknown as Partial<ThemeDraft>);
    const restored = applyDraftUndo(after, createDraftUndo(before, after)!);
    expect(restored).toStrictEqual(before);
    expect(restored.uploads.a![0].file).toBe(file);
  });

  it("바뀐 값이 없으면 실행 취소를 만들지 않는다", () => {
    const draft = draftOf({ colors: { one: "#123456" } });
    expect(createDraftUndo(draft, { ...draft, colors: { ...draft.colors } })).toBeNull();
  });
});

describe("AI 배색 재료 실행 취소", () => {
  const colorSeeds = { accent: "#ff6f91" };

  it("명령이 비운 시드를 되돌린다", () => {
    const before = draftOf({ candidateSelections: { bg: "ai" }, colorSeeds });
    const after = { ...before, candidateSelections: { bg: "mine" }, colorSeeds: undefined };
    expect(applyDraftUndo(after, createDraftUndo(before, after)!)).toStrictEqual(before);
  });

  it("시드를 건드리지 않은 명령은 그 뒤에 비워진 시드를 되살리지 않는다", () => {
    const before = draftOf({ colors: { one: "#123456" }, colorSeeds });
    const undo = createDraftUndo(before, { ...before, colors: { one: "#abcdef" } })!;
    expect(applyDraftUndo({ ...before, colors: { one: "#abcdef" }, colorSeeds: undefined }, undo).colorSeeds).toBeUndefined();
  });
});
