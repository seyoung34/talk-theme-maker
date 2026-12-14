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
        <Dialog.Overlay className="fixed inset-0 z-[110] bg-slate-950/40 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[111] w-[calc(100vw-32px)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-[24px] border border-[#dbe3ed] bg-white p-5 shadow-[0_24px_72px_rgba(15,23,42,0.24)] outline-none">
          <Dialog.Title className="text-lg font-black text-[#0f172a]">말풍선 설정을 덮어쓸까요?</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm font-semibold leading-6 text-[#64748b]">
            {pending ? <><strong className="font-black text-[#334155]">{pending.targetSlot.label}</strong>에 선택한 말풍선 이미지와 조절값을 적용합니다. 기존 설정은 바뀝니다.</> : null}
          </Dialog.Description>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Dialog.Close asChild><button type="button" className="min-h-11 rounded-xl border border-[#d1d5db] bg-white px-3 text-sm font-black text-[#475569] transition hover:bg-[#f8fafc]">취소</button></Dialog.Close>
            <button type="button" className="min-h-11 rounded-xl bg-[#0f172a] px-3 text-sm font-black text-white transition hover:bg-[#1e293b]" onClick={() => { if (pending) onConfirm(pending); }}>적용하기</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
