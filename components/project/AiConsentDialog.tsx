"use client";

import { useAppBack } from "@/components/runtime/useAppBack";
import { useEffect, useId, useRef, useState } from "react";

type AiConsentDialogProps = {
  saving: boolean;
  error: string | null;
  onAccept: () => void;
  onCancel: () => void;
};

/** 계정당 1회 표시되는 AI 생성 동의 확인창. 두 항목을 모두 확인해야 계속할 수 있다. */
export function AiConsentDialog({ saving, error, onAccept, onCancel }: AiConsentDialogProps) {
  const titleId = useId();
  const [transfer, setTransfer] = useState(false);
  const [rights, setRights] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel, saving]);

  useAppBack(true, () => { if (!saving) onCancel(); });

  const ready = transfer && rights && !saving;

  return (
    <div
      className="fixed inset-0 z-[110] grid place-items-center bg-[var(--tt-scrim)] p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-[min(440px,calc(100vw-32px))] rounded-tt-panel bg-tt-surface p-5 text-tt-ink shadow-tt-dialog focus:outline-none"
      >
        <h2 id={titleId} className="m-0 text-[18px] font-extrabold tracking-[-0.03em]">AI 테마 생성 전 확인</h2>
        <p className="mt-2 text-[13px] leading-6 text-tt-ink-soft">동의 기록은 계정에 저장돼요.</p>
        <div className="mt-4 grid gap-3">
          <label className="flex cursor-pointer items-start gap-2.5 text-[13px] font-semibold leading-6">
            <input type="checkbox" className="mt-1.5 size-4 shrink-0 accent-[var(--tt-ink,#111)]" checked={transfer} onChange={(event) => setTransfer(event.target.checked)} />
            <span>입력한 사진과 문장이 TalkTheme 서버와 외부 AI 모델 제공자에게 전송되고, 결과 생성·품질 확인·문의 대응에 필요한 기간 동안 보관되는 것에 동의합니다.</span>
          </label>
          <label className="flex cursor-pointer items-start gap-2.5 text-[13px] font-semibold leading-6">
            <input type="checkbox" className="mt-1.5 size-4 shrink-0 accent-[var(--tt-ink,#111)]" checked={rights} onChange={(event) => setRights(event.target.checked)} />
            <span>사진에 사람이 나온다면 본인이거나 그 사람의 동의를 받았고, 사진과 문장을 사용할 권리가 제게 있음을 확인합니다.</span>
          </label>
        </div>
        {error ? <p role="alert" className="mt-3 text-[12px] font-bold text-tt-ink">{error}</p> : null}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={saving} className="tt-press min-h-11 rounded-xl bg-tt-surface-quiet px-4 py-2 text-sm font-bold text-tt-ink-soft hover:text-tt-ink disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-tt-focus-ring">취소</button>
          <button type="button" onClick={onAccept} disabled={!ready} className="tt-press min-h-11 rounded-xl bg-tt-ink px-4 py-2 text-sm font-bold text-tt-surface disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring">
            {saving ? "저장 중" : "동의하고 계속"}
          </button>
        </div>
      </div>
    </div>
  );
}
