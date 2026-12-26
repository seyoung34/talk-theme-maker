"use client";

import { ArrowLeft, Menu, Phone, Search } from "lucide-react";
import { chatroomPreviewTitle } from "@/lib/theme/systemTemplates/previewScreenData";
import type { ThemePlatform } from "@/lib/theme/types";

/** 채팅방 헤더. 편집기 프리뷰와 갤러리 모달이 함께 쓴다. 부모는 `position: relative`이고 `container-type: inline-size`여야 한다. */
export function ChatroomHeader({ platform, foreground, iconColor, buttonBackground, onSelectIcon }: {
  platform: ThemePlatform;
  /** 배경 밝기에 맞춘 제목 색. Android는 아이콘도 이 색이다. */
  foreground: string;
  /** iOS 캡슐 안의 아이콘 색. */
  iconColor: string;
  buttonBackground: string;
  onSelectIcon?: () => void;
}) {
  return (
    <>
      {/* v2-ext: platform-specific chat headers; iOS centers the room title between capsule controls. */}
      <div className={`chatroom-header chatroom-header--${platform}`} style={{ color: foreground }}>
        {platform === "ios" ? <>
          <button aria-label="이전 화면" className="chatroom-header__capsule chatroom-header__back" onClick={onSelectIcon} style={{ backgroundColor: buttonBackground, color: iconColor }} type="button">
            <span className="chatroom-header__icon-button"><ArrowLeft aria-hidden="true" className="h-[62%] w-[62%]" strokeWidth={2} /></span>
            <span className="chatroom-header__count">762</span>
          </button>
          <strong className="chatroom-header__title">{chatroomPreviewTitle}</strong>
          <div aria-label="채팅방 기능" className="chatroom-header__capsule chatroom-header__actions" role="group" style={{ backgroundColor: buttonBackground, color: iconColor }}>
            <button aria-label="검색" className="chatroom-header__icon-button" onClick={onSelectIcon} type="button"><Search aria-hidden="true" className="h-[62%] w-[62%]" /></button>
            <button aria-label="음성 통화" className="chatroom-header__icon-button" onClick={onSelectIcon} type="button"><Phone aria-hidden="true" className="h-[62%] w-[62%]" /></button>
            <button aria-label="더보기" className="chatroom-header__icon-button" onClick={onSelectIcon} type="button"><Menu aria-hidden="true" className="h-[62%] w-[62%]" /></button>
          </div>
        </> : <>
          <div className="chatroom-header__lead">
            <button aria-label="이전 화면" className="chatroom-header__icon-button" onClick={onSelectIcon} type="button"><ArrowLeft aria-hidden="true" className="h-[57%] w-[57%]" /></button>
            <strong className="chatroom-header__title">{chatroomPreviewTitle}</strong>
          </div>
          <div aria-label="채팅방 기능" className="chatroom-header__actions" role="group" style={{ color: foreground }}>
            <button aria-label="검색" className="chatroom-header__icon-button" onClick={onSelectIcon} type="button"><Search aria-hidden="true" className="h-[57%] w-[57%]" strokeWidth={2.2} /></button>
            <button aria-label="음성 통화" className="chatroom-header__icon-button" onClick={onSelectIcon} type="button"><Phone aria-hidden="true" className="h-[57%] w-[57%]" strokeWidth={2.2} /></button>
            <button aria-label="더보기" className="chatroom-header__icon-button" onClick={onSelectIcon} type="button"><Menu aria-hidden="true" className="h-[57%] w-[57%]" strokeWidth={2.2} /></button>
          </div>
        </>}
      </div>

      <style jsx>{`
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
      `}</style>
    </>
  );
}
