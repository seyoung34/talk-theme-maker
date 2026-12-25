"use client";

import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { CloudUpload, Download, LoaderCircle, Save } from "lucide-react";
import * as Tooltip from "@radix-ui/react-tooltip";

export function HeaderIconButton({ label, onClick, busy, primary = false }: { label: string; onClick: () => void; busy: boolean; primary?: boolean }) {
  const { isAndroidPlayApp } = useAppChannel();
  const Icon = busy ? LoaderCircle : !primary ? Save : isAndroidPlayApp ? CloudUpload : Download;
  const accessibleLabel = busy ? (primary ? isAndroidPlayApp ? "저장 준비 중" : "다운로드 준비 중" : label === "시스템 템플릿으로 저장" ? "시스템 템플릿 저장 중" : "저장 중") : label;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button type="button" aria-label={accessibleLabel} aria-busy={busy} onClick={busy ? undefined : onClick} aria-disabled={busy} className={`tt-press grid size-11 shrink-0 place-items-center rounded-tt-control transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring aria-disabled:cursor-wait aria-disabled:opacity-50 ${primary ? "bg-tt-ink text-tt-surface hover:bg-tt-ink-soft" : "text-tt-ink-soft hover:bg-tt-surface-quiet hover:text-tt-ink"}`}>
          <Icon size={18} aria-hidden="true" className={busy ? "animate-spin motion-reduce:animate-none" : undefined} />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side="bottom" sideOffset={8} className="radix-tooltip-content z-[80] rounded-lg border border-tt-line bg-tt-surface px-3 py-2 text-xs font-semibold text-tt-ink shadow-lg">{accessibleLabel}</Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
