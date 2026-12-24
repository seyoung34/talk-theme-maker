"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";

type Props = {
  /** null이면 닫힌 상태다. */
  message: { text: string; modified: boolean } | null;
  onClose: () => void;
  onApply: (text: string) => void;
  onReset: () => void;
};

const secondaryButton = "min-h-11 rounded-xl border border-[#d1d5db] bg-white px-3 text-sm font-black text-[#475569] transition hover:bg-[#f8fafc]";

/** 채팅방 미리보기 말풍선의 문구를 고친다. 테마 데이터는 바꾸지 않는다. */
export function ChatMessageEditDialog({ message, onClose, onApply, onReset }: Props) {
  return (
    <Dialog.Root open={Boolean(message)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[110] bg-slate-950/40 backdrop-blur-[2px]" />
        <Dialog.Content aria-describedby={undefined} className="fixed left-1/2 top-1/2 z-[111] w-[calc(100vw-32px)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-[24px] border border-[#dbe3ed] bg-white p-5 shadow-[0_24px_72px_rgba(15,23,42,0.24)] outline-none">
          <Dialog.Title className="text-lg font-black text-[#0f172a]">메시지 수정</Dialog.Title>
          {message ? <Form message={message} onApply={onApply} onReset={onReset} /> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// 열릴 때마다 새로 마운트해 입력값이 현재 말풍선 문구에서 시작하게 한다.
function Form({ message, onApply, onReset }: { message: NonNullable<Props["message"]>; onApply: Props["onApply"]; onReset: Props["onReset"] }) {
  const [text, setText] = useState(message.text);

  return (
    <form onSubmit={(event) => { event.preventDefault(); if (text.trim()) onApply(text); }}>
      <textarea
        aria-label="메시지 내용"
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={5}
        maxLength={500}
        className="mt-4 w-full resize-none rounded-xl border border-[#d1d5db] bg-white p-3 text-base font-semibold leading-6 text-[#0f172a] outline-none focus-visible:border-[#0f172a]"
      />
      <div className="mt-3 flex items-center gap-2">
        {message.modified ? <button type="button" className={secondaryButton} onClick={onReset}>기본 문구로</button> : null}
        <Dialog.Close asChild><button type="button" className={`${secondaryButton} ml-auto`}>취소</button></Dialog.Close>
        <button type="submit" disabled={!text.trim()} className="min-h-11 rounded-xl bg-[#0f172a] px-5 text-sm font-black text-white transition hover:bg-[#1e293b] disabled:cursor-not-allowed disabled:opacity-40">적용</button>
      </div>
    </form>
  );
}
