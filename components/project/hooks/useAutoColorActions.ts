"use client";

import { useEffect, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { ProjectNotice as Notice } from "@/components/project/editorTypes";
import type { MobileSheetSnap } from "@/components/project/MobileEditSheet";
import { getSlotPaletteError } from "@/components/project/projectImporterHelpers";
import { getDerivedColorLink, type AutoColorLinkSummary, type SlotCandidateSelections, type SlotColors } from "@/components/project/projectModel";
import type { SlotColorState } from "@/components/project/slot-editor/types";
import type { SlotContrastWarning } from "@/components/project/slotContrast";
import { useLatestCallback } from "@/components/project/hooks/useLatestCallback";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import type { DraftCommand, DraftCommandContext, DraftCommandResult } from "@/lib/theme/project/draftCommands";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import { captureAutoColorSnapshot, restoreAutoColorSnapshot, type AutoColorSnapshot } from "@/lib/theme/project/autoColorUndo";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";

const shownAutoColorNotices = new Set<string>();
/** 같은 종류의 안내는 브라우저당 한 번만 보여 준다. 저장소를 못 쓰면 현재 탭에서만 막는다. */
export function markAutoColorNoticeSeen(kind: "background" | "manual") {
  const key = `talktheme:auto-color-notice:${kind}`;
  if (shownAutoColorNotices.has(key)) return false;
  try {
    if (window.localStorage.getItem(key)) return false;
    window.localStorage.setItem(key, "1");
  } catch { /* 저장이 불가능한 브라우저에서는 현재 탭에서만 중복을 막는다. */ }
  shownAutoColorNotices.add(key);
  return true;
}

/** `useProjectAutoColors`가 계산한, 자동 색 동작이 읽는 값. */
export type AutoColorInputs = {
  mainColorRecommendations: Record<string, string>;
  mainBackgroundFile: unknown;
  /** 메인·채팅·말풍선·잠금화면 분석 중 하나라도 끝나지 않았다. */
  autoColorPending: boolean;
  contrastWarnings: Record<string, SlotContrastWarning>;
  paletteErrors: { main: string | null; chat: string | null; bubble: string | null; passcode: string | null };
};

export type AutoColorActionsOptions = {
  slots: ThemeAssetSlot[];
  templateId: ThemeTemplateId;
  activeTemplate: ThemeTemplate;
  colors: SlotColors;
  candidateSelections: SlotCandidateSelections;
  selectedSlot: ThemeAssetSlot | undefined;
  autoColors: AutoColorInputs;
  getDraft: () => ThemeDraft;
  setColors: Dispatch<SetStateAction<SlotColors>>;
  setCandidateSelections: Dispatch<SetStateAction<SlotCandidateSelections>>;
  runCommand: (command: DraftCommand, ctx: DraftCommandContext) => DraftCommandResult;
  commandContext: () => DraftCommandContext;
  setNotice: Dispatch<SetStateAction<Notice | null>>;
  undoRef: MutableRefObject<{ snapshot: AutoColorSnapshot; notice: Notice } | null>;
  clearAutoColorUndo: (slotId?: string) => void;
  setSelectedSlotId: (slotId: string | undefined) => void;
  pulseSelection: () => void;
  revealSlot: (slot: ThemeAssetSlot) => void;
  focusSlot: (slotId: string | undefined) => void;
  setMobileSheetSnap: Dispatch<SetStateAction<MobileSheetSnap>>;
  scheduleInteractionEvent: (name: "color_changed", slot: ThemeAssetSlot, extra?: Record<string, string>) => void;
  trackFirstValueReached: (action: "color") => void;
};

/**
 * 색 변경·연동 해제·"배경에 맞추기"와 그에 딸린 안내(실행 취소, 직접 고른 색, 배경 변경 후 안내).
 *
 * 초안 규칙은 `draftCommands`가 가진다. 여기서는 명령 하나를 부르고 알림·GA·선택 이동만 조립한다.
 */
export function useAutoColorActions({
  slots, templateId, activeTemplate, colors, candidateSelections, selectedSlot, autoColors,
  getDraft, setColors, setCandidateSelections, runCommand, commandContext,
  setNotice, undoRef, clearAutoColorUndo,
  setSelectedSlotId, pulseSelection, revealSlot, focusSlot, setMobileSheetSnap,
  scheduleInteractionEvent, trackFirstValueReached,
}: AutoColorActionsOptions) {
  const { mainColorRecommendations, mainBackgroundFile, autoColorPending, contrastWarnings, paletteErrors } = autoColors;
  const [backgroundNoticePending, setBackgroundNoticePending] = useState(false);

  /**
   * 눌림·선택 색의 직접 지정을 해제해 기준 색 연동으로 되돌린다.
   *
   * 피커를 한 번 만지면 `colors[slot.id]`에 값이 써져 연동이 끊긴다. 이 경로가 없으면
   * 실수로 만진 사용자가 원래 상태로 돌아올 방법이 없다.
   */
  const unlinkColor = (slot: ThemeAssetSlot, preserveUndo = false) => {
    if (!preserveUndo) clearAutoColorUndo(slot.id);
    runCommand({ type: "unlink-color", slotId: slot.id }, commandContext());
    setSelectedSlotId(slot.id);
  };

  const showManualColorNotice = (slot: ThemeAssetSlot) => {
    if (!markAutoColorNoticeSeen("manual")) return;
    setNotice({ tone: "info", message: "이 색은 이제 직접 고른 색이에요. 배경이 바뀌어도 그대로 유지돼요", action: { label: "다시 자동으로", onAct: () => {
      if (getDerivedColorLink(slot, colors, candidateSelections, templateId, activeTemplate, slots)) unlinkColor(slot);
      else applyAutoColorLatest(slot);
    } } });
  };

  const changeColor = (slot: ThemeAssetSlot, value: string) => {
    clearAutoColorUndo(slot.id);
    const result = runCommand({ type: "set-color", slotId: slot.id, value }, commandContext());
    setSelectedSlotId(slot.id);
    scheduleInteractionEvent("color_changed", slot);
    trackFirstValueReached("color");
    if (result.effects.includes("color-unlinked-from-auto")) showManualColorNotice(slot);
  };

  const showAutoColorUndo = (slotIds: string[], message: string) => {
    clearAutoColorUndo();
    const draft = getDraft();
    const snapshot = captureAutoColorSnapshot(slotIds, draft.colors, draft.candidateSelections);
    const nextNotice: Notice = { tone: "success", message, autoDismissMs: 6000, action: { label: "실행 취소", onAct: () => {
      if (undoRef.current?.notice !== nextNotice) return;
      undoRef.current = null;
      const draft = getDraft();
      const restored = restoreAutoColorSnapshot(snapshot, draft.colors, draft.candidateSelections);
      setColors(restored.colors);
      setCandidateSelections(restored.selections);
      setNotice({ tone: "success", message: "되돌렸어요" });
    } } };
    undoRef.current = { snapshot, notice: nextNotice };
    setNotice(nextNotice);
  };

  const applyAutoColor = (slot: ThemeAssetSlot) => {
    if (autoColorPending) return;
    const color = mainColorRecommendations[slot.id];
    if (!color) return;
    showAutoColorUndo([slot.id], `‘${slot.label}’ 색을 배경에 맞췄어요`);
    runCommand({ type: "apply-auto-colors", values: { [slot.id]: color } }, commandContext());
    scheduleInteractionEvent("color_changed", slot, { asset_source: "auto" });
    trackFirstValueReached("color");
    if (selectedSlot?.id === slot.id) pulseSelection();
  };
  // 알림 버튼은 한참 뒤에 불리므로 그 시점의 최신 핸들러를 부른다.
  const applyAutoColorLatest = useLatestCallback(applyAutoColor);

  // 벌크 버튼과 상태 요약이 "무엇을 연동 대상으로 볼지" 같은 기준을 쓰게 필터를 하나로 둔다.
  const autoColorEligibleSlots = slots.filter((slot) => slot.autoColorRecipe && mainColorRecommendations[slot.id] && (mainBackgroundFile || slot.role !== "main_background_color"));
  const autoColorSummary: AutoColorLinkSummary = {
    linked: autoColorEligibleSlots.filter((slot) => candidateSelections[slot.id] === autoMainPaletteCandidateId).length,
    total: autoColorEligibleSlots.length,
  };

  const applyAutoColorToAll = () => {
    if (autoColorPending) return;
    const changed = autoColorEligibleSlots.filter((slot) => candidateSelections[slot.id] !== autoMainPaletteCandidateId);
    if (!changed.length) return;
    showAutoColorUndo(changed.map((slot) => slot.id), `색 ${changed.length}곳을 배경에 맞춰 자동으로 바꿨어요`);
    runCommand({ type: "apply-auto-colors", values: Object.fromEntries(changed.map((slot) => [slot.id, mainColorRecommendations[slot.id]])) }, commandContext());
  };
  const applyAutoColorToAllLatest = useLatestCallback(applyAutoColorToAll);

  const showBackgroundNotice = useLatestCallback(() => {
    if (!autoColorSummary.total) return;
    if (!markAutoColorNoticeSeen("background")) return;
    const unlinked = autoColorSummary.total - autoColorSummary.linked;
    if (unlinked > 0) {
      setNotice({ tone: "info", message: `직접 정한 색 ${unlinked}곳은 그대로 뒀어요`, action: { label: "배경에 맞추기", onAct: () => applyAutoColorToAllLatest() } });
    } else if (autoColorSummary.linked > 0) {
      setNotice({ tone: "info", message: `배경에 맞춰 색 ${autoColorSummary.linked}곳이 자동으로 바뀌었어요`, action: { label: "자세히", onAct: () => {
        const target = autoColorEligibleSlots[0];
        if (target) { revealSlot(target); focusSlot(target.id); setMobileSheetSnap("half"); }
      } } });
    }
  });
  useEffect(() => {
    if (!backgroundNoticePending || autoColorPending) return;
    setBackgroundNoticePending(false);
    showBackgroundNotice();
  }, [backgroundNoticePending, autoColorPending, showBackgroundNotice]);

  // 편집 패널이 쓰는 값은 선택 슬롯 하나 기준이다. 배경 짝의 색상 모드는 색상 슬롯 기준 상태를 따로 받는다.
  const getColorState = (target: ThemeAssetSlot): SlotColorState => ({
    recommendedColor: mainColorRecommendations[target.id],
    contrastWarning: contrastWarnings[target.id],
    imageColorPaletteError: getSlotPaletteError(target, paletteErrors),
    isAutoColor: candidateSelections[target.id] === autoMainPaletteCandidateId,
    canApplyAutoColor: Boolean(target.autoColorRecipe && mainColorRecommendations[target.id] && !autoColorPending && (mainBackgroundFile || target.role !== "main_background_color")),
    onApplyAutoColor: () => applyAutoColor(target),
  });
  const selectedColorState: SlotColorState = selectedSlot
    ? getColorState(selectedSlot)
    : { imageColorPaletteError: getSlotPaletteError(selectedSlot, paletteErrors), isAutoColor: false, canApplyAutoColor: false, onApplyAutoColor: () => undefined };

  return {
    /** 배경 이미지가 바뀌었다는 사실을 알린다. 분석이 끝난 뒤 한 번만 안내가 뜬다. */
    notifyBackgroundSourceChanged: () => setBackgroundNoticePending(true),
    showManualColorNotice,
    changeColor,
    unlinkColor,
    showAutoColorUndo,
    applyAutoColor,
    applyAutoColorToAll,
    autoColorSummary,
    getColorState,
    selectedColorState,
    canApplyAutoColorToAll: Boolean(!autoColorPending && Object.keys(mainColorRecommendations).length),
  };
}
