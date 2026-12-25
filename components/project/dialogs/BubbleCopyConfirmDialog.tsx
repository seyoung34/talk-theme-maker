"use client";

import * as Dialog from "@radix-ui/react-dialog";
import type { ThemeAssetSlot } from "@/lib/theme/templates";

export type PendingBubbleCopy = {
  sourceSlot: ThemeAssetSlot;
  targetSlot: ThemeAssetSlot;
};

type BubbleCopyConfirmDialogProps = {
  pending: PendingBubbleCopy | null;
  onCancel: () => void;
  onConfirm: (copy: PendingBubbleCopy) => void;
};

/** 쌍 말풍선으로 설정을 복사하기 전에 덮어쓰기 여부를 확인한다. */
export function BubbleCopyConfirmDialog({ pending, onCancel, onConfirm }: BubbleCopyConfirmDialogProps) {
  return (
    <Dialog.Root open={Boolean(pending)} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[110] bg-[var(--tt-scrim)]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[111] w-[calc(100vw-32px)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-[18px] border border-tt-line bg-tt-surface p-5 shadow-tt-dialog outline-none">
          <Dialog.Title className="text-lg font-bold text-tt-ink">말풍선 설정을 덮어쓸까요?</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm leading-6 text-tt-ink-muted">
            {pending ? <><strong className="font-semibold text-tt-ink">{pending.targetSlot.label}</strong>의 이미지와 조절값이 바뀌어요.</> : null}
          </Dialog.Description>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Dialog.Close asChild><button type="button" className="min-h-11 rounded-xl border border-tt-line-strong bg-tt-surface px-3 text-sm font-semibold text-tt-ink-soft transition hover:bg-tt-surface-quiet">취소</button></Dialog.Close>
            <button type="button" className="min-h-11 rounded-xl bg-tt-ink px-3 text-sm font-semibold text-tt-on-ink transition hover:bg-tt-ink-soft" onClick={() => { if (pending) onConfirm(pending); }}>적용</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
