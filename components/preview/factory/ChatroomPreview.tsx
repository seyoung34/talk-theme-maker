"use client";

import { ArrowLeft, Menu, Phone, Search } from "lucide-react";
import { useState } from "react";
import { type BubbleEditState, type SlotCandidateSelections } from "@/components/project/projectModel";
import type { ThemeProjectAnalysis } from "@/lib/theme/project/types";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";
import { type ChatMessageTexts, canvasTopInset, isEditableChatMessage, previewCanvasHeight, previewCanvasWidth, sampleMessages } from "./chatroom/layout";
import { ChatMessageEditDialog } from "./chatroom/ChatMessageEditDialog";
import { useBubblePress } from "./chatroom/useBubblePress";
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
      {backgroundSlot ? (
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
          {hotspots.map((hotspot) => (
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

      {/* v2-ext: platform-specific chat headers; iOS centers the room title between capsule controls. */}
      <div className={`chatroom-header chatroom-header--${platform}`} style={{ color: headerForeground }}>
        {isIos ? <>
          <button aria-label="이전 화면" className="chatroom-header__capsule chatroom-header__back" onClick={selectHeaderIcon} style={{ backgroundColor: headerButtonBackground, color: menuIconColor }} type="button">
            <span className="chatroom-header__icon-button"><ArrowLeft aria-hidden="true" className="h-[62%] w-[62%]" strokeWidth={2} /></span>
            <span className="chatroom-header__count">762</span>
          </button>
          <strong className="chatroom-header__title">채팅방</strong>
          <div aria-label="채팅방 기능" className="chatroom-header__capsule chatroom-header__actions" role="group" style={{ backgroundColor: headerButtonBackground, color: menuIconColor }}>
            <button aria-label="검색" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><Search aria-hidden="true" className="h-[62%] w-[62%]" /></button>
            <button aria-label="음성 통화" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><Phone aria-hidden="true" className="h-[62%] w-[62%]" /></button>
            <button aria-label="더보기" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><Menu aria-hidden="true" className="h-[62%] w-[62%]" /></button>
          </div>
        </> : <>
          <div className="chatroom-header__lead">
            <button aria-label="이전 화면" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><ArrowLeft aria-hidden="true" className="h-[57%] w-[57%]" /></button>
            <strong className="chatroom-header__title">채팅방</strong>
          </div>
          <div aria-label="채팅방 기능" className="chatroom-header__actions" role="group" style={{ color: headerForeground }}>
            <button aria-label="검색" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><Search aria-hidden="true" className="h-[57%] w-[57%]" strokeWidth={2.2} /></button>
            <button aria-label="음성 통화" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><Phone aria-hidden="true" className="h-[57%] w-[57%]" strokeWidth={2.2} /></button>
            <button aria-label="더보기" className="chatroom-header__icon-button" onClick={selectHeaderIcon} type="button"><Menu aria-hidden="true" className="h-[57%] w-[57%]" strokeWidth={2.2} /></button>
          </div>
        </>}
      </div>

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

        .chatroom-header {
          position: absolute;
          z-index: 25;
          top: 3.6%;
          left: 4%;
          right: 4%;
          display: flex;
          height: 5.3%;
          align-items: center;
          justify-content: space-between;
          font-size: clamp(12px, 4.2cqw, 18px);
        }

        .chatroom-header__title {
          overflow: hidden;
          max-width: 52%;
          font-size: 1em;
          font-weight: 700;
          line-height: 1.2;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .chatroom-header__lead,
        .chatroom-header__actions,
        .chatroom-header__capsule {
          display: flex;
          flex: none;
          align-items: center;
        }

        .chatroom-header__lead {
          min-width: 0;
          gap: 0.12em;
        }

        .chatroom-header--android {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          column-gap: clamp(2px, 1cqw, 5px);
        }

        .chatroom-header--android .chatroom-header__lead {
          width: 100%;
          gap: 0.08em;
        }

        .chatroom-header--android .chatroom-header__title {
          min-width: 0;
          max-width: none;
          flex: 1 1 auto;
        }

        .chatroom-header__actions {
          gap: 0.05em;
        }

        .chatroom-header__icon-button {
          display: grid;
          width: clamp(24px, 9cqw, 34px);
          height: clamp(26px, 10cqw, 38px);
          flex: none;
          place-items: center;
          padding: 0;
          border: 0;
          border-radius: 999px;
          color: inherit;
          background: transparent;
        }

        .chatroom-header--ios {
          display: grid;
          grid-template-columns: 1fr auto 1fr;
          justify-items: center;
          gap: 2%;
        }

        .chatroom-header--ios .chatroom-header__title {
          max-width: 100%;
          grid-column: 2;
          text-align: center;
        }

        .chatroom-header--ios .chatroom-header__capsule {
          height: 92%;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 999px;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.1), inset 0 1px rgba(255, 255, 255, 0.08);
          backdrop-filter: blur(12px);
        }

        .chatroom-header--ios .chatroom-header__back {
          grid-column: 1;
          justify-self: start;
          gap: 0;
          padding: 0 0.58em 0 0.16em;
          color: inherit;
          cursor: pointer;
        }

        .chatroom-header__count {
          padding-right: 0.3em;
          font-variant-numeric: tabular-nums;
          font-size: 0.88em;
        }

        .chatroom-header--ios .chatroom-header__actions {
          grid-column: 3;
          justify-self: end;
          gap: 0.02em;
          padding: 0 0.12em;
        }

        .chatroom-header--ios .chatroom-header__icon-button {
          width: clamp(22px, 8cqw, 31px);
          height: clamp(24px, 9cqw, 35px);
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
