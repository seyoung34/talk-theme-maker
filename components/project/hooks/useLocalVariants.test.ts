// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useEditorHistory } from "@/components/project/hooks/useEditorHistory";
import { useLocalVariants } from "@/components/project/hooks/useLocalVariants";
import { useThemeDraft } from "@/components/project/hooks/useThemeDraft";
import { autoToneCandidateId } from "@/lib/theme/autoColor";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import type { DraftCommandContext } from "@/lib/theme/project/draftCommands";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";

const slots = getThemeSlots("android");
const template = getThemeTemplate("basic");
const title = slots.find((slot) => slot.role === "main_title_color")!;
const commandContext = (): DraftCommandContext => ({ slots, templateId: "basic", template, platform: "android", now: 1 });

describe("useLocalVariants", () => {
  it("직접 고른 색을 남기고 A/B를 적용하며, 이전 한 번으로 원복한다", async () => {
    const { result } = renderHook(() => {
      const store = useThemeDraft(createInitialThemeDraft("android", "basic"));
      const history = useEditorHistory({ getDraft: store.getDraft, replaceDraft: store.replaceDraft, getRoleDraft: () => undefined, seedRoleDraft: () => {}, getAiProject: () => undefined, changeAiProject: () => {}, isBlocked: () => false, onRestored: () => {} });
      const variants = useLocalVariants({ getDraft: store.getDraft, getRoleDraft: () => undefined, seedRoleDraft: () => {}, replaceDraft: store.replaceDraft, runCommand: store.runCommand, commandContext, history, isBlocked: () => false, imageSurfaces: () => ({}) });
      return { ...store, history, variants };
    });
    act(() => { result.current.runCommand({ type: "set-color", slotId: title.id, value: "#123456" }, commandContext()); });
    const before = result.current.draft;
    const [a, b] = result.current.variants.propose("어둡게")!.variants!;
    await act(async () => { await result.current.variants.apply(a); });
    expect(result.current.draft.themeMode).toBe("dark");
    expect(result.current.draft.colors[title.id]).toBe("#123456");
    expect(Object.values(result.current.draft.candidateSelections)).toContain(autoToneCandidateId);
    const applied = result.current.draft;
    await act(async () => { await result.current.variants.apply(b); });
    expect(result.current.draft.colors).not.toEqual(applied.colors);
    act(() => { result.current.history.undo(); });
    expect(result.current.draft).toEqual(applied);
    act(() => { result.current.history.undo(); });
    expect(result.current.draft).toEqual(before);
  });
});
