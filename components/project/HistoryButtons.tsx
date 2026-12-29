"use client";

import { Redo2, Undo2 } from "lucide-react";

export type HistoryControl = { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };

/** 이전/다음 아이콘 버튼. 둘 곳의 모양은 `className`이 정한다. */
export function HistoryButtons({ history, className, tabIndex }: { history: HistoryControl; className: string; tabIndex?: number }) {
  return (
    <>
      <button type="button" onClick={history.undo} disabled={!history.canUndo} aria-label="이전" title="이전 (Ctrl+Z)" aria-keyshortcuts="Control+Z Meta+Z" tabIndex={tabIndex} className={`${className} disabled:cursor-default disabled:opacity-30`}>
        <Undo2 size={18} aria-hidden="true" />
      </button>
      <button type="button" onClick={history.redo} disabled={!history.canRedo} aria-label="다음" title="다음 (Ctrl+Shift+Z)" aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y" tabIndex={tabIndex} className={`${className} disabled:cursor-default disabled:opacity-30`}>
        <Redo2 size={18} aria-hidden="true" />
      </button>
    </>
  );
}
