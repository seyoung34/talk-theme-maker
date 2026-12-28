"use client";

import { Hash, SendHorizontal, Plus, Smile } from "lucide-react";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import { inputBarHeightRatio } from "./layout";
import { hexToRgba } from "./previewUtils";

/** iOS 입력바는 테마의 입력바 배경색을 칠하지 않고 채팅방 배경이 비치는 유리로 그린다(실기기 확인). */
export const iosGlassInputBarColor = "rgba(255, 255, 255, 0.16)";

// v2-ext: platform-aware pill input modeled after iOS capsules and Android chat controls.
export function ChatroomInputBarV2({
  platform,
  iosAppearance = false,
  inputBackground,
  sendButtonColor,
  inputTextColor,
  sendIconColor,
  menuIconColor,
  menuButtonColor,
  inputSlot,
  sendSlot,
  inputTextSlot,
  sendIconSlot,
  menuIconSlot,
  menuButtonSlot,
  selectedSlotId,
  onSelectSlot,
}: {
  platform: ThemePlatform;
  iosAppearance?: boolean;
  inputBackground: string;
  sendButtonColor: string;
  inputTextColor: string;
  sendIconColor: string;
  menuIconColor: string;
  menuButtonColor: string;
  inputSlot?: ThemeAssetSlot;
  sendSlot?: ThemeAssetSlot;
  inputTextSlot?: ThemeAssetSlot;
  sendIconSlot?: ThemeAssetSlot;
  menuIconSlot?: ThemeAssetSlot;
  menuButtonSlot?: ThemeAssetSlot;
  selectedSlotId?: string;
  onSelectSlot?: (slotId: string) => void;
}) {
  const isIos = platform === "ios" || iosAppearance;
  // 슬롯 없이 그림으로만 쓰는 갤러리 모달에서 `undefined`끼리 같아 선택으로 보이지 않게 한다.
  const isSelected = (slot?: ThemeAssetSlot) => Boolean(slot) && selectedSlotId === slot?.id;

  return (
    <div
      className="chatroom-inputbar absolute inset-x-0 bottom-0 z-30"
      style={{
        height: `${inputBarHeightRatio * 100}%`,
      }}
    >
      <button
        type="button"
        className="absolute inset-0"
        aria-label="입력바 선택"
        onClick={() => {
          if (inputSlot) onSelectSlot?.(inputSlot.id);
        }}
      />

      <div
        className={`chatroom-inputbar__pill chatroom-inputbar__pill--${isIos ? "ios" : "android"} ${platform === "ios" ? "chatroom-inputbar__pill--glass" : ""} ${isSelected(inputSlot) ? "chatroom-inputbar__pill--selected" : ""}`}
        style={{
          // v2-ext: preserve enough transparency for the timeline to pass visibly under the pill.
          backgroundColor: platform === "ios" ? iosGlassInputBarColor : hexToRgba(inputBackground, isIos ? 0.78 : 0.86),
          color: inputTextColor,
        }}
      >
        <button type="button" aria-label="추가" className={`chatroom-inputbar__control ${isSelected(menuIconSlot) || isSelected(menuButtonSlot) ? "ring-2 ring-[#60a5fa]" : ""}`} style={{ backgroundColor: menuButtonColor, color: menuIconColor }} onClick={(event) => { event.stopPropagation(); onSelectSlot?.(menuIconSlot?.id ?? menuButtonSlot?.id ?? ""); }}>
          <Plus aria-hidden="true" className="h-[58%] w-[58%]" strokeWidth={2.2} />
        </button>

        <button
          type="button"
          className={`chatroom-inputbar__placeholder ${isSelected(inputTextSlot) ? "ring-2 ring-[#60a5fa]" : ""}`}
          style={{ color: inputTextColor }}
          onClick={(event) => {
            event.stopPropagation();
            if (inputTextSlot) onSelectSlot?.(inputTextSlot.id);
          }}
        >사용자 입력</button>

        <button type="button" aria-label="이모지" className="chatroom-inputbar__control" style={{ backgroundColor: menuButtonColor, color: menuIconColor }} onClick={(event) => { event.stopPropagation(); onSelectSlot?.(menuIconSlot?.id ?? menuButtonSlot?.id ?? ""); }}>
          <Smile aria-hidden="true" className="h-[58%] w-[58%]" strokeWidth={2.1} />
        </button>

        <button type="button" aria-label={platform === "ios" ? "해시태그" : "보내기"} className={`chatroom-inputbar__control ${isSelected(sendSlot) || isSelected(sendIconSlot) ? "ring-2 ring-[#60a5fa]" : ""}`} style={{ backgroundColor: isIos ? menuButtonColor : sendButtonColor, color: isIos ? menuIconColor : sendIconColor }} onClick={(event) => { event.stopPropagation(); if (sendSlot) onSelectSlot?.(sendSlot.id); }}>
          {isIos ? <Hash aria-hidden="true" className="h-[58%] w-[58%]" strokeWidth={2.2} onClick={(event) => { event.stopPropagation(); if (sendIconSlot) onSelectSlot?.(sendIconSlot.id); }} /> : <SendHorizontal aria-hidden="true" className="h-[58%] w-[58%]" strokeWidth={2.5} onClick={(event) => { event.stopPropagation(); if (sendIconSlot) onSelectSlot?.(sendIconSlot.id); }} />}
        </button>
      </div>

      <style jsx>{`
        .chatroom-inputbar {
          pointer-events: none;
        }

        .chatroom-inputbar > button[aria-label="입력바 선택"] {
          z-index: 0;
          pointer-events: auto;
        }

        .chatroom-inputbar__pill {
          position: absolute;
          z-index: 1;
          left: 4.5%;
          right: 4.5%;
          bottom: 32%;
          display: flex;
          height: 75%;
          align-items: center;
          gap: clamp(3px, 1.8cqw, 8px);
          padding: 0 clamp(4px, 1.8cqw, 8px);
          border: 0;
          border-radius: 999px;
          box-shadow: 0 4px 12px rgba(15, 23, 42, 0.14);
          backdrop-filter: blur(16px);
          pointer-events: auto;
        }

        .chatroom-inputbar__pill--glass {
          box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.28), 0 4px 12px rgba(15, 23, 42, 0.14);
        }

        .chatroom-inputbar__pill--selected {
          outline: 2px solid #60a5fa;
          outline-offset: -2px;
        }

        .chatroom-inputbar__control {
          display: grid;
          width: clamp(20px, 8.6cqw, 32px);
          height: clamp(20px, 8.6cqw, 32px);
          flex: none;
          place-items: center;
          padding: 0;
          border: 0;
          border-radius: 50%;
        }

        .chatroom-inputbar__placeholder {
          min-width: 0;
          flex: 1;
          overflow: hidden;
          padding: 0 0.2em;
          border: 0;
          border-radius: 999px;
          background: transparent;
          font-size: clamp(10px, 4.15cqw, 16px);
          font-weight: 500;
          line-height: 1;
          text-align: left;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .chatroom-inputbar__pill--ios .chatroom-inputbar__control:last-child {
          margin-left: -0.08em;
        }

        @media (prefers-reduced-motion: no-preference) {
          .chatroom-inputbar__control {
            transition: transform var(--tt-time-small-enter) var(--tt-ease-preview-press);
          }

          .chatroom-inputbar__control:active {
            transform: scale(0.9);
          }
        }
      `}</style>
    </div>
  );
}


export function ChatroomInputBar({
  inputBackground,
  sendButtonColor,
  inputTextColor,
  sendIconColor,
  inputSlot,
  sendSlot,
  inputTextSlot,
  sendIconSlot,
  selectedSlotId,
  onSelectSlot,
}: {
  inputBackground: string;
  sendButtonColor: string;
  inputTextColor: string;
  sendIconColor: string;
  inputSlot?: ThemeAssetSlot;
  sendSlot?: ThemeAssetSlot;
  inputTextSlot?: ThemeAssetSlot;
  sendIconSlot?: ThemeAssetSlot;
  selectedSlotId?: string;
  onSelectSlot?: (slotId: string) => void;
}) {
  return (
    <div
      className={`absolute inset-x-0 bottom-0 z-30 border-t border-white/25 ${selectedSlotId === inputSlot?.id ? "ring-2 ring-inset ring-[#60a5fa]" : ""}`}
      style={{
        height: `${inputBarHeightRatio * 100}%`,
        backgroundColor: hexToRgba(inputBackground, 0.96),
      }}
    >
      <button
        type="button"
        className="absolute inset-0"
        aria-label="입력바 선택"
        onClick={() => {
          if (inputSlot) onSelectSlot?.(inputSlot.id);
        }}
      />

      <div className="relative flex h-full items-center gap-[clamp(0.45rem,2.8%,0.75rem)] px-[clamp(0.65rem,4%,1rem)] py-[clamp(0.35rem,2.2%,0.65rem)] [container-type:inline-size]">
        <span className="grid aspect-square h-[clamp(2rem,70%,2.65rem)] shrink-0 place-items-center rounded-full bg-[#edf6f8] text-[#078aa3]">
          <Plus className="h-[58%] w-[58%]" strokeWidth={2.4} />
        </span>

        <div className="flex h-[clamp(2rem,72%,2.8rem)] min-w-0 flex-1 items-center gap-[clamp(0.35rem,2.4%,0.6rem)] rounded-full bg-[#edf6f8] pl-[clamp(0.85rem,5%,1.35rem)] pr-[clamp(0.35rem,2%,0.5rem)]">
          <span className="min-w-0 flex-1 truncate text-[clamp(0.98rem,4.2cqw,1.55rem)] font-medium text-[#a8c1c8] ">메시지 입력</span>
          <span className="grid aspect-square h-[82%] shrink-0 place-items-center rounded-full bg-[#dbecef] text-[#386f79]">
            <Smile className="h-[58%] w-[58%]" strokeWidth={2.2} />
          </span>
        </div>

        <button
          type="button"
          className={`grid aspect-square h-[clamp(2rem,70%,2.65rem)] shrink-0 place-items-center rounded-full text-[#078aa3] ${selectedSlotId === sendSlot?.id ? "ring-2 ring-[#60a5fa]" : ""}`}
          style={{ backgroundColor: sendButtonColor }}
          onClick={(event) => {
            event.stopPropagation();
            if (sendSlot) onSelectSlot?.(sendSlot.id);
          }}
        >
          <SendHorizontal className="h-[58%] w-[58%]" strokeWidth={3} />
        </button>
      </div>
    </div>
  );
}
