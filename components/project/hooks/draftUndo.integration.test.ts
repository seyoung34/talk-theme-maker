// @vitest-environment happy-dom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAutoColorActions } from "@/components/project/hooks/useAutoColorActions";
import { useDraftUndo } from "@/components/project/hooks/useDraftUndo";
import { useEditorNotice } from "@/components/project/hooks/useEditorNotice";
import { useSlotMutations } from "@/components/project/hooks/useSlotMutations";
import { useThemeDraft } from "@/components/project/hooks/useThemeDraft";
import { autoMainPaletteCandidateId, autoToneCandidateId } from "@/lib/theme/autoColor";
import { createBubbleFamilyDesignSpec, type GeneratedBubbleDesign } from "@/lib/theme/bubbleBuilder";
import { createInitialThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import type { DraftCommandContext } from "@/lib/theme/project/draftCommands";
import { createLatestRequestTracker } from "@/lib/theme/project/materializeFile";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";

vi.mock("@/lib/analytics/ga4", () => ({ trackAnalyticsEvent: vi.fn() }));

const slots = getThemeSlots("android");
const template = getThemeTemplate("basic");
const slotOf = (role: string) => slots.find((slot) => slot.role === role)!;
const me1 = slotOf("bubble_me_1");
const me2 = slotOf("bubble_me_2");
const background = slotOf("main_background_color");
const title = slotOf("main_title_color");
const direct = slotOf("main_section_title_color");
const geometry = { stretch: { x: 10, y: 20 }, contentInsets: { top: 1, right: 2, bottom: 3, left: 4 } };
const upload = { id: "user-upload", file: new File(["x"], "x.png"), source: "user" as const };

/** 편집기가 조립하는 것과 같은 순서로 실제 초안·명령·실행 취소를 잇는다. */
function setup(patch: (draft: ThemeDraft) => Partial<ThemeDraft>, selected = me1) {
  const base = createInitialThemeDraft("android", "basic");
  const initial: ThemeDraft = { ...base, ...patch(base) };
  const { result } = renderHook(() => {
    const store = useThemeDraft(initial);
    const { draft, getDraft, runCommand, replaceDraft } = store;
    const { notice, setNotice, announcement, announce, undoRef, clearAutoColorUndo } = useEditorNotice("same");
    const commandContext = (): DraftCommandContext => ({ slots, templateId: "basic", template, platform: "android", now: 1 });
    const runWithUndo = useDraftUndo({ getDraft, replaceDraft, setNotice, undoRef, clearAutoColorUndo, announce, onRestored: vi.fn() });
    const { colors, candidateSelections, uploads } = draft;
    const colorsApi = useAutoColorActions({
      slots, templateId: "basic", activeTemplate: template, colors, candidateSelections, selectedSlot: selected,
      autoColors: {
        mainColorRecommendations: {}, mainBackgroundFile: undefined, autoColorPending: false, contrastWarnings: {}, paletteErrors: {},
        paletteContext: { platform: "android", slots, colors, selections: candidateSelections, templateId: "basic", template, imageColorPalette: null, themeMode: "light", imageBackedRoles: [] },
      } as unknown as Parameters<typeof useAutoColorActions>[0]["autoColors"],
      runCommand, commandContext, setNotice, runWithUndo, clearAutoColorUndo,
      setSelectedSlotId: vi.fn(), pulseSelection: vi.fn(), scheduleInteractionEvent: vi.fn(), trackFirstValueReached: vi.fn(),
    });
    const tracker = { current: createLatestRequestTracker() };
    const mutations = useSlotMutations({
      slots, templateId: "basic", activeTemplate: template, platform: "android", uploads, candidateSelections,
      selectedSlot: selected, selectedBubbleSlot: "me", adminAssets: [], getDraft, runCommand, commandContext, setNotice, clearAutoColorUndo, runWithUndo,
      materialization: { uploadRequestTrackerRef: tracker, invalidatePendingSlotUpload: (id) => tracker.current.invalidate(id), trackPendingSlotRead: vi.fn(), runPlatformBound: (task) => task() },
      navigation: { focusSlot: vi.fn(), revealSlot: vi.fn() },
      analytics: { scheduleInteractionEvent: vi.fn(), trackFirstValueReached: vi.fn() },
      effects: { onBackgroundSourceChanged: vi.fn(), onLiveBubblePreviewReset: vi.fn(), showManualColorNotice: vi.fn() },
    });
    return { draft, notice, announcement, ...colorsApi, ...mutations };
  });
  return { result, initial };
}

beforeEach(() => {
  window.localStorage.clear();
  // 처음 한 번만 뜨는 "직접 고른 색" 안내가 실행 취소 알림을 대신하지 않게 한다.
  window.localStorage.setItem("talktheme:auto-color-notice:manual", "1");
});

describe("실행 취소가 있는 슬롯 동작", () => {
  it("말풍선 복사는 편집값이 있어도 바로 적용되고, 되돌리면 이전 선택과 편집값이 돌아온다", async () => {
    const { result, initial } = setup((base) => ({
      uploads: { [me1.id]: [upload] },
      candidateSelections: { ...base.candidateSelections, [me1.id]: upload.id },
      bubbleGeometry: { [me2.id]: geometry },
    }));
    act(() => result.current.copyBubbleToSlotPair(me1));
    await waitFor(() => expect(result.current.notice?.action?.label).toBe("실행 취소"));
    expect(result.current.draft.candidateSelections[me2.id]).toBe(upload.id);

    act(() => result.current.notice!.action!.onAct());
    expect(result.current.draft).toStrictEqual(initial);
    expect(result.current.announcement).toBe("되돌렸어요");
  });

  it("업로드 삭제를 되돌리면 파일이 돌아오고 그 사이의 다른 편집은 남는다", () => {
    const { result } = setup(() => ({ uploads: { [me1.id]: [upload] } }));
    act(() => result.current.removeUploadedSlotCandidate(me1, upload.id));
    expect(result.current.notice?.message).toBe("이미지를 삭제했어요");
    expect(result.current.draft.uploads[me1.id] ?? []).toEqual([]);

    const undo = result.current.notice!.action!.onAct;
    act(() => result.current.changeColor(title, "#123456"));
    act(() => undo());
    expect(result.current.draft.uploads[me1.id]![0].file).toBe(upload.file);
    expect(result.current.draft.colors[title.id]).toBe("#123456");
  });

  it("말풍선 만들기 적용을 되돌리면 그림·선택·글자색이 모두 이전으로 돌아온다", () => {
    const { result, initial } = setup(() => ({ uploads: { [me1.id]: [upload] }, bubbleGeometry: { [me1.id]: geometry } }));
    const range = { start: 1, end: 2 };
    const design = {
      spec: createBubbleFamilyDesignSpec("me"),
      asset: { platform: "android", role: "bubble_me_1", variant: "first", file: new File(["n"], "n.png"), markers: { top: range, left: range, right: range, bottom: range }, insets: { top: 1, right: 1, bottom: 1, left: 1 }, stretch: { x: 1, y: 1 } },
      warnings: [],
    } as unknown as GeneratedBubbleDesign;
    act(() => { void result.current.applyBubbleDesign(design, {}); });
    expect(result.current.draft).not.toEqual(initial);
    expect(result.current.notice?.action?.label).toBe("실행 취소");
    act(() => result.current.notice!.action!.onAct());
    expect(result.current.draft).toStrictEqual(initial);
  });

  it("같은 슬롯을 다시 편집하면 실행 취소가 만료된다", () => {
    const { result } = setup(() => ({ uploads: { [me1.id]: [upload] } }));
    act(() => result.current.removeUploadedSlotCandidate(me1, upload.id));
    const undo = result.current.notice!.action!.onAct;
    act(() => result.current.changeBubbleGeometry(geometry));
    act(() => undo());
    expect(result.current.draft.uploads[me1.id] ?? []).toEqual([]);
  });
});

describe("테마 전체 톤 적용", () => {
  const tone = { color: "#FFDEE6", family: "pink" as const, seedColor: "#FFFFFF", step: 2 };
  const autoTheme = (base: ThemeDraft): Partial<ThemeDraft> => ({
    colors: { [background.id]: "#80FFFFFF", [title.id]: "#1F2937", [direct.id]: "#004488" },
    candidateSelections: { ...base.candidateSelections, [background.id]: autoMainPaletteCandidateId, [title.id]: autoMainPaletteCandidateId, [direct.id]: "manual" },
  });

  it("고른 색과 자동 색은 바꾸고 직접 색은 지키며, 한 번에 되돌린다", () => {
    const { result, initial } = setup(autoTheme, background);
    act(() => result.current.applyTone(background, tone));
    const { colors, candidateSelections } = result.current.draft;
    expect(colors[background.id]).toBe("#80FFDEE6");
    expect(candidateSelections[background.id]).not.toBe(autoMainPaletteCandidateId);
    expect(colors[title.id]).not.toBe("#1F2937");
    expect(candidateSelections[title.id]).toBe(autoToneCandidateId);
    expect(colors[direct.id]).toBe("#004488");
    expect(result.current.notice).toMatchObject({ message: expect.stringContaining("핑크 톤을 테마에 적용했어요"), action: { label: "실행 취소" } });

    act(() => result.current.notice!.action!.onAct());
    expect(result.current.draft).toStrictEqual(initial);
  });

  it("직접 고른 색 하나를 바꾸면 다른 슬롯은 그대로다", () => {
    const { result, initial } = setup(autoTheme, background);
    act(() => result.current.changeColor(background, "#80FFDEE6"));
    expect(result.current.draft.colors).toEqual({ ...initial.colors, [background.id]: "#80FFDEE6" });
  });
});
