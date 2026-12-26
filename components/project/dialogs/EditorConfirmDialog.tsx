"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useRef } from "react";

type EditorConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  /** 되돌릴 수 없는 동작이면 확인 버튼을 경고색으로 그린다. */
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/**
 * 편집기 공용 확인 대화상자. 기본 포커스는 항상 "취소"다.
 * 내보내기(z-101)·말풍선 빌더(z-91)·인앱 안내(z-120) 위에서도 뜨므로 그보다 높게 둔다.
 */
export function EditorConfirmDialog({ open, title, description, confirmLabel, danger = false, onCancel, onConfirm }: EditorConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[130] bg-[var(--tt-scrim)]" />
        <Dialog.Content
          role="alertdialog"
          className="fixed left-1/2 top-1/2 z-[131] w-[calc(100vw-32px)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-[18px] border border-tt-line bg-tt-surface p-5 shadow-tt-dialog outline-none"
          // Radix는 바깥 누름을 click 뒤에 판정한다. 그때는 이 창이 이미 닫혀 뒤의 대화상자(내보내기)까지 닫히므로 여기서 멈춘다.
          onClick={(event) => event.stopPropagation()}
          onOpenAutoFocus={(event) => { event.preventDefault(); cancelRef.current?.focus(); }}
        >
          <Dialog.Title className="text-lg font-bold text-tt-ink">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 break-keep text-sm leading-6 text-tt-ink-muted">{description}</Dialog.Description>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button ref={cancelRef} type="button" className="min-h-11 rounded-xl border border-tt-line-strong bg-tt-surface px-3 text-sm font-semibold text-tt-ink-soft transition hover:bg-tt-surface-quiet" onClick={onCancel}>취소</button>
            <button type="button" className={`min-h-11 rounded-xl px-3 text-sm font-semibold transition ${danger ? "bg-[var(--color-error)] text-[var(--color-on-error)] hover:opacity-90" : "bg-tt-ink text-tt-on-ink hover:bg-tt-ink-soft"}`} onClick={onConfirm}>{confirmLabel}</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
