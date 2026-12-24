import { memo, type ComponentProps, type ReactNode } from "react";
import { PreviewHint } from "./PreviewHint";
import { ChatroomPreview } from "@/components/preview/ChatroomPreview";
import { CommonAssetsPreview } from "@/components/preview/CommonAssetsPreview";
import { PasscodePreview } from "@/components/preview/PasscodePreview";
import { ThemeScreensPreview } from "@/components/preview/ThemeScreensPreview";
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
  className,
  deviceFrame = false,
  hintSuppressed = false,
  onSelectSlot,
  onNavigate,
  chatMessageTexts,
  onChatMessageTextChange,
  passcodeMode = "number",
  onPasscodeModeChange = () => {},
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
  className?: string;
  /** 채팅방·메인·탭·더보기 미리보기를 기기 프레임 안에 그린다(플랫폼 토글이 보이는 조건과 같을 때만). 잠금·공통 화면은 그대로다. */
  deviceFrame?: boolean;
  hintSuppressed?: boolean;
  onSelectSlot: (slotId: string | undefined) => void;
  onNavigate?: (section: ThemeSection) => void;
  chatMessageTexts?: ComponentProps<typeof ChatroomPreview>["messageTexts"];
  onChatMessageTextChange?: ComponentProps<typeof ChatroomPreview>["onMessageTextChange"];
}) {
  const chatroomActive = activeSection === "chatroom";
  const framePlatform = analysis.summary.platform;
  const frame = (content: ReactNode) => (deviceFrame ? <PreviewPhoneFrame platform={framePlatform}>{content}</PreviewPhoneFrame> : content);
  const frameContainer = deviceFrame ? " [container-type:size]" : "";

  return (
    <aside onClickCapture={() => document.dispatchEvent(new Event("tt-preview-interaction"))} className={`relative preview-selection-motion grid min-h-0 place-items-center text-[13px] leading-[1.45]  ${deviceFrame && activeSection !== "common" ? "overflow-visible" : "overflow-hidden"}  ${className ?? ""}`} data-selection-pulse={selectionPulseKey % 2}>
      <PreviewHint suppressed={hintSuppressed} />
      <div
        className={`col-start-1 row-start-1 grid h-full min-h-0 w-full min-w-0 place-items-center${frameContainer} ${chatroomActive ? "" : "pointer-events-none invisible"}`}
        aria-hidden={!chatroomActive}
      >
        {frame(<ChatroomPreview
          analysis={analysis}
          platform={analysis.summary.platform}
          slots={slots}
          selectedSlotId={selectedSlotId}
          colors={colors}
          selections={selections}
          template={template}
          templateId={templateId}
          bubbleEdits={bubbleEdits}
          onSelectSlot={onSelectSlot}
          onBack={() => onNavigate?.("tabs")}
          messageTexts={chatMessageTexts}
          onMessageTextChange={onChatMessageTextChange}
        />)}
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
            <PasscodePreview mode={passcodeMode} onModeChange={onPasscodeModeChange} analysis={analysis} slots={slots} selectedSlotId={selectedSlotId} colors={colors} selections={selections} template={template} templateId={templateId} onSelectSlot={onSelectSlot} deviceFrame={deviceFrame} />
          ) : (
            frame(<ThemeScreensPreview analysis={analysis} section={activeSection} slots={slots} selectedSlotId={selectedSlotId} colors={colors} selections={selections} template={template} templateId={templateId} onSelectSlot={onSelectSlot} />)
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
