"use client";

import { useState } from "react";
import { type BubbleEditState, type SlotCandidateSelections } from "@/components/project/projectModel";
import type { ThemeProjectAnalysis } from "@/lib/theme/project/types";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";
import { type ChatMessageTexts, canvasTopInset, isEditableChatMessage, previewCanvasHeight, previewCanvasWidth, sampleMessages } from "./chatroom/layout";
import { ChatMessageEditDialog } from "./chatroom/ChatMessageEditDialog";
import { useBubblePress } from "./chatroom/useBubblePress";
import { ChatroomHeader } from "./chatroom/ChatroomHeader";
import { ChatroomInputBarV2 } from "./chatroom/ChatroomInputBar";

import { useChatroomPreview } from "./chatroom/useChatroomPreview";


export function ChatroomPreview({
  analysis,
  platform,
  slots,
  colors,
  selections,
  template,
  templateId,
  bubbleEdits,
  selectedSlotId,
  showSelectionOutline = true,
  onSelectSlot,
  iosInputBarAppearance = false,
  compactScrollEnd = false,
  messageTexts,
  onMessageTextChange,
  onSceneSettled,
  readOnly = false,
}: {
  analysis: ThemeProjectAnalysis;
  platform: ThemePlatform;
  slots: ThemeAssetSlot[];
  colors: Record<string, string | undefined>;
  selections: SlotCandidateSelections;
  template: ThemeTemplate;
  templateId: ThemeTemplateId;
  bubbleEdits: Partial<Record<ThemeResourceRole, BubbleEditState>>;
  selectedSlotId?: string;
  /** 말풍선 선택선은 캔버스에 그려 CSS로 숨길 수 없다. */
  showSelectionOutline?: boolean;
  onSelectSlot?: (slotId: string) => void;
  iosInputBarAppearance?: boolean;
  compactScrollEnd?: boolean;
  /** 넘기지 않으면 컴포넌트 안에서만 문구를 보관한다. */
  messageTexts?: ChatMessageTexts;
  onMessageTextChange?: (messageIndex: number, text: string | undefined) => void;
  /** 배경·프로필·말풍선을 모두 받아(실패 포함) 캔버스에 그렸는지 알린다. */
  onSceneSettled?: (settled: boolean) => void;
  /** 보기 전용. 말풍선·배경 선택과 문구 편집을 없애고 헤더·입력바를 비활성화한다. 대화 스크롤은 남는다. */
  readOnly?: boolean;
}) {
  const [localTexts, setLocalTexts] = useState<ChatMessageTexts>({});
  const texts = messageTexts ?? localTexts;
  const changeText = onMessageTextChange ?? ((messageIndex: number, text: string | undefined) => setLocalTexts((current) => ({ ...current, [messageIndex]: text })));
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const bubblePress = useBubblePress(setEditingIndex);
  const {
    canvasRef,
    backgroundImageUrl,
    hotspots,
    contentCanvasHeight,
    headerForeground,
    isIos,
    inputBackground,
    sendButtonColor,
    chatBackgroundColor,
    sendIconColor,
    inputTextColor,
    menuIconColor,
    menuButtonColor,
    backgroundSlot,
    inputSlot,
    sendSlot,
    inputTextSlot,
    sendIconSlot,
    menuIconSlot,
    menuButtonSlot,
    headerButtonBackground,
    selectHeaderIcon,
  } = useChatroomPreview({
    analysis,
    platform,
    slots,
    colors,
    selections,
    template,
    templateId,
    bubbleEdits,
    selectedSlotId,
    showSelectionOutline,
    onSelectSlot,
    iosInputBarAppearance,
    compactScrollEnd,
    messageTexts: texts,
    onSceneSettled,
  });

  return (
    <div data-platform={platform} className="chatroom-preview relative mx-auto aspect-1080/2123 h-full max-h-full w-auto max-w-full overflow-hidden rounded-xl border border-transparent bg-white shadow-[0_12px_32px_rgba(15,23,42,0.08)]">
      {backgroundSlot && !readOnly ? (
        <button
          type="button"
          className={`absolute inset-0 z-0 ${selectedSlotId === backgroundSlot.id ? "ring-2 ring-inset ring-[#60a5fa]" : ""}`}
          aria-label="채팅방 배경 선택"
          onClick={() => onSelectSlot?.(backgroundSlot.id)}
        />
      ) : null}

      <div
        className="absolute inset-0 z-[1]"
        style={{
          backgroundColor: chatBackgroundColor || template.defaults.chatBackground,
          backgroundImage: backgroundImageUrl ? `url("${backgroundImageUrl}")` : undefined,
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          backgroundSize: "cover",
        }}
      />

      <div
        className="absolute inset-x-0 z-10 overflow-x-hidden overflow-y-auto chatroom-scroll"
        style={{
          // v2-ext: iOS scrolls behind both chrome layers; Android keeps its header reserved.
          top: isIos ? "0%" : `${(canvasTopInset / previewCanvasHeight) * 100}%`,
          bottom: "0%",
        }}
      >
        <div className="relative w-full" style={{ aspectRatio: `${previewCanvasWidth} / ${contentCanvasHeight}` }}>
          {/* width/height를 JSX로 주면 React가 값을 다시 쓸 때 캔버스가 지워진다. 크기는 그리는 쪽(`fitChatCanvas`)만 정한다. */}
          <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
          {!readOnly && hotspots.map((hotspot) => (
            <button
              key={hotspot.messageIndex}
              type="button"
              // iOS Safari의 길게 누르기 콜아웃과 글자 선택을 막는다.
              className="absolute z-20 select-none bg-transparent [-webkit-touch-callout:none]"
              style={{
                left: `${(hotspot.x / previewCanvasWidth) * 100}%`,
                top: `${(hotspot.y / contentCanvasHeight) * 100}%`,
                width: `${(hotspot.width / previewCanvasWidth) * 100}%`,
                height: `${(hotspot.height / contentCanvasHeight) * 100}%`,
              }}
              aria-label={hotspot.slotId}
              data-message-index={hotspot.messageIndex}
              {...bubblePress(isEditableChatMessage(hotspot.messageIndex) ? hotspot.messageIndex : null, () => onSelectSlot?.(hotspot.slotId))}
            />
          ))}
        </div>
      </div>

      <div inert={readOnly} className="contents">
      <ChatroomHeader platform={platform} foreground={headerForeground} iconColor={menuIconColor} buttonBackground={headerButtonBackground} onSelectIcon={selectHeaderIcon} />

      <ChatroomInputBarV2
        platform={platform}
        iosAppearance={iosInputBarAppearance}
        inputBackground={inputBackground}
        sendButtonColor={sendButtonColor}
        inputTextColor={inputTextColor}
        sendIconColor={sendIconColor}
        menuIconColor={menuIconColor}
        menuButtonColor={menuButtonColor}
        inputSlot={inputSlot}
        sendSlot={sendSlot}
        inputTextSlot={inputTextSlot}
        sendIconSlot={sendIconSlot}
        menuIconSlot={menuIconSlot}
        menuButtonSlot={menuButtonSlot}
        selectedSlotId={selectedSlotId}
        onSelectSlot={onSelectSlot}
      />
      </div>

      <ChatMessageEditDialog
        message={editingIndex === null ? null : {
          text: texts[editingIndex] ?? sampleMessages[editingIndex].text,
          modified: texts[editingIndex] !== undefined,
        }}
        onClose={() => setEditingIndex(null)}
        onApply={(text) => {
          if (editingIndex !== null) changeText(editingIndex, text === sampleMessages[editingIndex].text ? undefined : text);
          setEditingIndex(null);
        }}
        onReset={() => {
          if (editingIndex !== null) changeText(editingIndex, undefined);
          setEditingIndex(null);
        }}
      />

      <style jsx>{`
        .chatroom-preview {
          container-type: inline-size;
        }

        .chatroom-scroll {
          scrollbar-width: thin;
          scrollbar-color: rgba(15, 23, 42, 0.26) transparent;
        }

        .chatroom-scroll::-webkit-scrollbar {
          width: 4px;
        }

        .chatroom-scroll::-webkit-scrollbar-track {
          background: transparent;
        }

        .chatroom-scroll::-webkit-scrollbar-thumb {
          border-radius: 999px;
          background: rgba(15, 23, 42, 0.26);
        }
      `}</style>
    </div>
  );
}
export { ChatroomInputBarV2 } from "./chatroom/ChatroomInputBar";
