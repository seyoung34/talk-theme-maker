import { memo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { ChatroomPreview } from "@/components/preview/ChatroomPreview";
import { CommonAssetsPreview } from "@/components/preview/CommonAssetsPreview";
import { PasscodePreview } from "@/components/preview/PasscodePreview";
import { ThemeScreensPreview } from "@/components/preview/ThemeScreensPreview";
import { usePreviewReady, type PreviewReadySignal, type PreviewUnsettledReason } from "@/components/project/hooks/usePreviewReady";
import { PreviewPhoneFrame } from "@/components/project/PreviewPhoneFrame";
import type { BubbleEditState, SlotCandidateSelections, SlotColors } from "@/components/project/projectModel";
import type { ThemeProjectAnalysis } from "@/lib/theme/project/types";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemeResourceRole, ThemeSection, ThemeSlotGroup } from "@/lib/theme/types";

export const ProjectPreviewPanel = memo(function ProjectPreviewPanel({
  analysis,
  activeSection,
  template,
  templateId,
  slots,
  editorSlots = slots,
  colors,
  selections,
  bubbleEdits,
  selectedSlotId,
  selectionPulseKey = 0,
  showSelectionOutline = true,
  className,
  deviceFrame = false,
  onSelectSlot,
  onNavigate,
  chatMessageTexts,
  onChatMessageTextChange,
  passcodeMode = "number",
  onPasscodeModeChange = () => {},
  onPreviewReady,
  onPreviewUnsettled,
  readOnly = false,
  hideContrastWarning = false,
}: {
  passcodeMode?: "number" | "pattern";
  onPasscodeModeChange?: (mode: "number" | "pattern") => void;
  analysis: ThemeProjectAnalysis;
  activeSection: ThemeSection;
  template: ThemeTemplate;
  templateId: ThemeTemplateId;
  slots: ThemeAssetSlot[];
  editorSlots?: ThemeAssetSlot[];
  colors: SlotColors;
  selections: SlotCandidateSelections;
  bubbleEdits: Partial<Record<ThemeResourceRole, BubbleEditState>>;
  selectedSlotId?: string;
  selectionPulseKey?: number;
  /** 끄면 프리뷰 안의 활성 슬롯 외곽선·말풍선 선택선·pulse를 숨긴다. 선택 자체는 유지된다. */
  showSelectionOutline?: boolean;
  className?: string;
  /** 채팅방·메인·탭·더보기 미리보기를 기기 프레임 안에 그린다(플랫폼 토글이 보이는 조건과 같을 때만). 잠금·공통 화면은 그대로다. */
  deviceFrame?: boolean;
  onSelectSlot: (slotId: string | undefined) => void;
  onNavigate?: (section: ThemeSection) => void;
  chatMessageTexts?: ComponentProps<typeof ChatroomPreview>["messageTexts"];
  onChatMessageTextChange?: ComponentProps<typeof ChatroomPreview>["onMessageTextChange"];
  /** 보이는 폰의 첫 장면이 다 그려지고 자리가 멈췄을 때 마운트당 한 번 부른다. 기기 프레임이 있는 화면에서만 온다. */
  onPreviewReady?: (signal: PreviewReadySignal) => void;
  /** 기한 안에 준비되지 못했거나 그 전에 사라졌을 때 `onPreviewReady` 대신 한 번 부른다. */
  onPreviewUnsettled?: (reason: PreviewUnsettledReason) => void;
  /** 보기 전용(관리자 Export 확인). 슬롯 선택·문구 편집·포커스가 일어나지 않는다. 대화 스크롤과 암호 입력은 된다. */
  readOnly?: boolean;
  hideContrastWarning?: boolean;
}) {
  const chatroomActive = activeSection === "chatroom";
  const framePlatform = analysis.summary.platform;
  // 채팅방 폰은 다른 화면에서도 숨은 채로 함께 있다. 앵커는 보이는 폰에만 건다.
  const activeFrameRef = useRef<HTMLDivElement | null>(null);
  const [chatroomSettled, setChatroomSettled] = useState(false);
  const [screensSettled, setScreensSettled] = useState(false);
  usePreviewReady({ frameRef: activeFrameRef, section: activeSection, platform: framePlatform, sceneSettled: chatroomActive ? chatroomSettled : screensSettled, onReady: onPreviewReady, onUnsettled: onPreviewUnsettled });
  const frame = (content: ReactNode, active: boolean) => (deviceFrame ? <PreviewPhoneFrame platform={framePlatform} frameRef={active ? activeFrameRef : undefined}>{content}</PreviewPhoneFrame> : content);
  const frameContainer = deviceFrame ? " [container-type:size]" : "";
  // 친구·채팅·더보기 화면은 누르면 슬롯을 고르는 것 말고는 동작이 없어 통째로 비활성화한다.
  const screens = (content: ReactNode) => (readOnly ? <div inert>{content}</div> : content);

  return (
    <aside className={`relative preview-selection-motion grid min-h-0 place-items-center text-[13px] leading-[1.45]  ${deviceFrame && activeSection !== "common" ? "overflow-visible" : "overflow-hidden"}  ${className ?? ""}`} data-selection-pulse={selectionPulseKey % 2} data-selection-outline={showSelectionOutline ? undefined : "off"}>
      <div
        className={`col-start-1 row-start-1 grid h-full min-h-0 w-full min-w-0 place-items-center${frameContainer} ${chatroomActive ? "" : "pointer-events-none invisible"}`}
        aria-hidden={!chatroomActive}
      >
        {frame(<ChatroomPreview
          analysis={analysis}
          platform={analysis.summary.platform}
          slots={slots}
          selectedSlotId={selectedSlotId}
          showSelectionOutline={showSelectionOutline}
          colors={colors}
          selections={selections}
          template={template}
          templateId={templateId}
          bubbleEdits={bubbleEdits}
          onSelectSlot={onSelectSlot}
          onBack={() => onNavigate?.("tabs")}
          messageTexts={chatMessageTexts}
          onMessageTextChange={onChatMessageTextChange}
          onSceneSettled={setChatroomSettled}
          readOnly={readOnly}
        />, chatroomActive)}
      </div>
      {!chatroomActive ? (
        <div className={`grid w-full min-w-0 h-full min-h-0 col-start-1 row-start-1 place-items-center${deviceFrame && activeSection !== "common" && activeSection !== "passcode" ? frameContainer : ""}`}>
          {activeSection === "common" ? (
            <CommonAssetsPreview
              analysis={analysis}
              activeGroup={getCommonActiveGroup(editorSlots, selectedSlotId)}
              slots={editorSlots.filter((slot) => slot.section === "common")}
              selectedSlotId={selectedSlotId}
              onSelectSlot={onSelectSlot}
            />
          ) : activeSection === "passcode" ? (
            <PasscodePreview mode={passcodeMode} onModeChange={onPasscodeModeChange} analysis={analysis} slots={slots} selectedSlotId={selectedSlotId} colors={colors} selections={selections} template={template} templateId={templateId} onSelectSlot={onSelectSlot} deviceFrame={deviceFrame} hideContrastWarning={hideContrastWarning} />
          ) : (
            frame(screens(<ThemeScreensPreview analysis={analysis} section={activeSection} slots={slots} selectedSlotId={selectedSlotId} colors={colors} selections={selections} template={template} templateId={templateId} onSelectSlot={onSelectSlot} onSceneSettled={setScreensSettled} />), true)
          )}
        </div>
      ) : null}
    </aside>
  );
});

function getCommonActiveGroup(slots: ThemeAssetSlot[], selectedSlotId?: string): Extract<ThemeSlotGroup, "icon" | "profiles" | "launcher"> {
  const selected = slots.find((slot) => slot.section === "common" && slot.id === selectedSlotId);
  if (selected?.group === "icon" || selected?.group === "launcher" || selected?.group === "profiles") return selected.group;
  return "profiles";
}
