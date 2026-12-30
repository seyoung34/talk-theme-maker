"use client";

import { useEffect, useState } from "react";
import { Redo2, Undo2 } from "lucide-react";
import * as Tooltip from "@radix-ui/react-tooltip";

export type HistoryControl = { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };

/** 이전/다음 아이콘 버튼. 둘 곳의 모양은 `className`이 정한다. */
export function HistoryButtons({ history, className, tabIndex }: { history: HistoryControl; className: string; tabIndex?: number }) {
  const [mac, setMac] = useState(false);
  useEffect(() => { setMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform)); }, []);
  return (
    <Tooltip.Provider delayDuration={260}>
      {([
        { label: "이전", shortcut: mac ? "⌘Z" : "Ctrl+Z", keys: "Control+Z Meta+Z", enabled: history.canUndo, action: history.undo, Icon: Undo2 },
        { label: "다음", shortcut: mac ? "⌘Shift+Z" : "Ctrl+Shift+Z", keys: "Control+Shift+Z Meta+Shift+Z Control+Y", enabled: history.canRedo, action: history.redo, Icon: Redo2 },
      ]).map(({ label, shortcut, keys, enabled, action, Icon }) => (
        <Tooltip.Root key={label}>
          <Tooltip.Trigger asChild>
            <button type="button" onClick={() => { if (enabled) action(); }} aria-disabled={!enabled} aria-label={label} aria-keyshortcuts={keys} tabIndex={tabIndex} className={`${className} aria-disabled:cursor-default aria-disabled:opacity-30`}>
              <Icon size={18} aria-hidden="true" />
            </button>
          </Tooltip.Trigger>
          <Tooltip.Portal><Tooltip.Content side="bottom" sideOffset={8} className="radix-tooltip-content z-[80] rounded-lg border border-tt-line bg-tt-surface px-3 py-2 text-xs font-semibold text-tt-ink shadow-lg">{label} ({shortcut})</Tooltip.Content></Tooltip.Portal>
        </Tooltip.Root>
      ))}
    </Tooltip.Provider>
  );
}
