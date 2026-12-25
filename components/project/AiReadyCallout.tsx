"use client";
import { useEffect, useState } from "react";
import { X } from "lucide-react";

// Keep dismissal when mobile controls remount after a sheet/layout change.
const dismissedResults = new Set<string>();
function remember(previous: Set<string>, key: string): Set<string> {
  dismissedResults.add(key);
  return new Set(previous).add(key);
}

export function AiReadyCallout({ resultKey, open, onOpen, placement = "side", onVisibilityChange }: { placement?: "side" | "below"; resultKey?: string; open: boolean; onOpen: () => void; onVisibilityChange?: (visible: boolean) => void }) {
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set(dismissedResults));
  useEffect(() => {
    if (open && resultKey) setDismissed(previous => remember(previous, resultKey));
  }, [open, resultKey]);
  const visible = Boolean(resultKey && !open && !dismissed.has(resultKey) && !dismissedResults.has(resultKey));
  useEffect(() => {
    onVisibilityChange?.(visible);
    return () => onVisibilityChange?.(false);
  }, [visible, onVisibilityChange]);
  if (!visible || !resultKey) return null;
  return <div key={resultKey} data-placement={placement} role="status" className={`tt-ai-ready-callout absolute z-[90] flex w-56 items-center gap-1 rounded-xl bg-tt-ink p-2 text-tt-surface shadow-lg ${placement === "below" ? "right-0 top-full mt-2" : "left-full top-0 ml-2"}`}>
    <button type="button" className="min-h-11 flex-1 px-1 text-left text-xs font-semibold" onClick={() => { setDismissed(previous => remember(previous, resultKey)); onOpen(); }}>AI 에셋이 준비됐어요</button>
    <button type="button" aria-label="AI 준비 알림 닫기" className="grid size-11 shrink-0 place-items-center" onClick={() => setDismissed(previous => remember(previous, resultKey))}><X size={14} /></button>
  </div>;
}
