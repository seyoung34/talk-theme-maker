"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { ComponentProps } from "react";
import type { ProjectPreviewPanel } from "@/components/project/ProjectPreviewPanel";
import type { useAiEditorBridge } from "@/components/project/hooks/useAiEditorBridge";
import type { EditorNavigation } from "@/components/project/hooks/useEditorNavigation";
import { slotEditFromRole } from "@/components/project/projectImporterHelpers";
import type { BubbleEditState } from "@/components/project/projectModel";
import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeResourceRole, ThemeSection } from "@/lib/theme/types";

const bubbleRoles = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const;

type Options = {
  activeTemplate: ThemeTemplate;
  templateId: ThemeTemplateId;
  platform: ThemePlatform;
  slots: ThemeAssetSlot[];
  authoringSlots: ThemeAssetSlot[];
  adminCompatibilitySlots: ThemeAssetSlot[];
  draft: ThemeDraft;
  liveBubblePreview: { role: ThemeResourceRole; edit: BubbleEditState } | null;
  aiPreview: ReturnType<typeof useAiEditorBridge>["aiPreview"];
  nav: Pick<EditorNavigation, "selectedSlot" | "previewSection" | "setPreviewSection" | "selectionPulseKey" | "selectPreviewSlot">;
  showPlatformToggle: boolean;
  passcodeMode: "number" | "pattern";
  setPasscodeMode: (mode: "number" | "pattern") => void;
  showSelectionOutline: boolean;
};

/**
 * 프리뷰가 읽는 분석·말풍선 편집·색 선택을 만든다. 프리뷰는 내보내기와 같은 프로젝트 상태를 읽어야 하므로
 * 값은 모두 `draft`에서 파생하고, AI 비교 프리뷰가 있을 때만 그쪽으로 바꿔 끼운다.
 */
export function useEditorPreviewModel({ activeTemplate, templateId, platform, slots, authoringSlots, adminCompatibilitySlots, draft, liveBubblePreview, aiPreview, nav, showPlatformToggle, passcodeMode, setPasscodeMode, showSelectionOutline }: Options) {
  const { uploads, colors, candidateSelections, bubbleGeometry, bubbleMarkers, bubbleInsets, bubbleStretch, bubbleFlipX } = draft;
  const { selectedSlot, previewSection, setPreviewSection, selectionPulseKey, selectPreviewSlot } = nav;
  const analysis = useMemo(
    () => createThemeProjectAnalysis(activeTemplate, platform, slots, uploads, colors, candidateSelections),
    [activeTemplate, platform, slots, uploads, colors, candidateSelections],
  );
  const previewBubbleEdits = useMemo(
    () => Object.fromEntries(bubbleRoles.map((role) => [role, slotEditFromRole(role, slots, bubbleGeometry, bubbleMarkers, bubbleInsets, bubbleStretch, bubbleFlipX)])),
    [slots, bubbleGeometry, bubbleMarkers, bubbleInsets, bubbleStretch, bubbleFlipX],
  );
  const renderedPreviewBubbleEdits = useMemo(
    () => liveBubblePreview ? { ...previewBubbleEdits, [liveBubblePreview.role]: liveBubblePreview.edit } : previewBubbleEdits,
    [liveBubblePreview, previewBubbleEdits],
  );
  const compareAnalysis = useMemo(
    () => aiPreview ? createThemeProjectAnalysis(activeTemplate, platform, slots, aiPreview.uploads, aiPreview.colors, aiPreview.candidateSelections) : analysis,
    [activeTemplate, aiPreview, analysis, platform, slots],
  );
  const compareBubbleEdits = useMemo(
    () => aiPreview ? Object.fromEntries(bubbleRoles.map((role) => [role, slotEditFromRole(role, slots, aiPreview.bubbleGeometry, aiPreview.bubbleMarkers, aiPreview.bubbleInsets, aiPreview.bubbleStretch, aiPreview.bubbleFlipX)])) : renderedPreviewBubbleEdits,
    [aiPreview, renderedPreviewBubbleEdits, slots],
  );
  // 고급 호환 슬롯은 명시적으로 선택했을 때만 공통 리소스 미리보기에 더한다. 기본 미리보기의
  // 정보 밀도는 일반 편집기와 같게 유지한다.
  const previewEditorSlots = useMemo(
    () => (selectedSlot && adminCompatibilitySlots.some((slot) => slot.id === selectedSlot.id) ? [...authoringSlots, selectedSlot] : authoringSlots),
    [adminCompatibilitySlots, authoringSlots, selectedSlot],
  );
  // 프리뷰는 memo로 감싸므로 핸들러 참조가 렌더마다 바뀌면 안 된다. 최신 클로저는 ref로 읽는다.
  const selectPreviewSlotRef = useRef(selectPreviewSlot);
  selectPreviewSlotRef.current = selectPreviewSlot;
  const handlePreviewSelectSlot = useCallback((slotId: string | undefined) => selectPreviewSlotRef.current(slotId), []);
  const handlePreviewNavigate = useCallback((section: ThemeSection) => setPreviewSection(section), [setPreviewSection]);
  // 채팅방 미리보기의 문구 덮어쓰기. 플랫폼·화면을 오가도 남아야 해서 프리뷰가 아니라 편집기가 들고 있다.
  // 미리보기 전용이라 draft(저장·내보내기)에는 넣지 않는다.
  const [chatMessageTexts, setChatMessageTexts] = useState<ComponentProps<typeof ProjectPreviewPanel>["chatMessageTexts"]>({});
  const handleChatMessageTextChange = useCallback((messageIndex: number, text: string | undefined) => setChatMessageTexts((current) => ({ ...current, [messageIndex]: text })), []);
  const previewColors = aiPreview?.colors ?? colors;
  const previewSelections = aiPreview?.candidateSelections ?? candidateSelections;
  const previewPasscodeMode = platform === "android" ? passcodeMode : "number" as const;
  const previewSelectedSlotId = selectedSlot?.id;
  const previewProps = useMemo<ComponentProps<typeof ProjectPreviewPanel>>(() => ({
    passcodeMode: previewPasscodeMode,
    onPasscodeModeChange: setPasscodeMode,
    analysis: compareAnalysis,
    activeSection: previewSection,
    template: activeTemplate,
    templateId,
    slots,
    editorSlots: previewEditorSlots,
    colors: previewColors,
    selections: previewSelections,
    bubbleEdits: compareBubbleEdits,
    selectedSlotId: previewSelectedSlotId,
    selectionPulseKey,
    showSelectionOutline,
    deviceFrame: showPlatformToggle,
    onSelectSlot: handlePreviewSelectSlot,
    onNavigate: handlePreviewNavigate,
    chatMessageTexts,
    onChatMessageTextChange: handleChatMessageTextChange,
  }), [activeTemplate, chatMessageTexts, handleChatMessageTextChange, compareAnalysis, compareBubbleEdits, handlePreviewNavigate, handlePreviewSelectSlot, previewColors, previewEditorSlots, previewPasscodeMode, previewSection, previewSelectedSlotId, previewSelections, selectionPulseKey, setPasscodeMode, showPlatformToggle, showSelectionOutline, slots, templateId]);

  return { analysis, previewProps };
}
