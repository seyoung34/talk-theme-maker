import { useAppBack } from "@/components/runtime/useAppBack";

type ExitConfirmDialogProps = {
  hasUnsavedChanges: boolean;
  isExporting: boolean;
  isSaving: boolean;
  saveFailed: boolean;
  /** 관리자 편집은 자동 저장하지 않는다. 그때는 저장된다고 말하지 않고 바로 버리고 나갈지 묻는다. */
  autosaves?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  onDiscard: () => void;
};

export function ExitConfirmDialog({
  hasUnsavedChanges,
  isExporting,
  isSaving,
  saveFailed,
  autosaves = true,
  onCancel,
  onConfirm,
  onDiscard,
}: ExitConfirmDialogProps) {
  useAppBack(true, () => { if (!isSaving) onCancel(); });
  const losesChanges = !autosaves && hasUnsavedChanges;
  const description = saveFailed || (losesChanges && !isExporting)
    ? "지금 종료하면 최근 변경 사항이 사라져요."
    : isExporting
      ? "파일을 준비하고 있어요. 지금 종료하면 받지 못할 수 있어요."
      : hasUnsavedChanges
        ? "최근 변경 사항은 자동 저장돼요."
        : "저장할 변경 사항이 없어요.";

  return (
    <div className="tt-dialog-overlay fixed inset-0 z-[100] grid place-items-center bg-[var(--tt-scrim)] p-4" role="dialog" aria-modal="true" aria-label="편집 종료 확인" aria-busy={isSaving}>
      <section className="tt-dialog-card grid w-full max-w-[360px] gap-5 rounded-[18px] border border-[var(--tt-line)] bg-tt-surface p-5 shadow-tt-dialog">
        <div className="grid gap-1">
          <h2 className="text-lg font-semibold text-[var(--tt-ink)]">{saveFailed && autosaves ? "자동 저장하지 못했어요" : "편집을 종료할까요?"}</h2>
          <p className="text-sm leading-6 text-[var(--tt-ink-muted)]">{description}</p>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="min-h-11 rounded-xl border border-[var(--tt-line-strong)] bg-tt-surface px-4 py-2 text-sm font-semibold text-[var(--tt-ink-soft)] disabled:cursor-wait disabled:opacity-60" onClick={onCancel} disabled={isSaving}>편집 계속하기</button>
          {saveFailed || losesChanges ? (
            <button type="button" className="min-h-11 rounded-xl bg-[var(--color-error)] px-4 py-2 text-sm font-semibold text-[var(--color-on-error)]" onClick={onDiscard}>저장하지 않고 종료</button>
          ) : (
            <button type="button" className="tt-press min-h-11 rounded-xl bg-[var(--tt-ink)] px-4 py-2 text-sm font-semibold text-tt-on-ink disabled:cursor-wait disabled:opacity-60" onClick={onConfirm} disabled={isSaving}>{isSaving ? "자동 저장 중…" : "편집 종료하기"}</button>
          )}
        </div>
      </section>
    </div>
  );
}
