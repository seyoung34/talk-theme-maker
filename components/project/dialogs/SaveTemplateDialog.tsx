import * as Dialog from "@radix-ui/react-dialog";
import { useRef } from "react";
import { X } from "lucide-react";
import { templateNameMaxLength, validateTemplateName } from "@/lib/theme/templateName";
import { persistenceNotice } from "@/lib/theme/project/persistenceNotice";

type ActiveUserTemplate = { id: string; name: string; createdAt: number };

export function SaveTemplateDialog({ open = true, activeUserTemplate, isSaving, mode, name, onClose, onModeChange, onNameChange, onSubmit }: {
  open?: boolean;
  activeUserTemplate: ActiveUserTemplate | null;
  isSaving: boolean;
  mode: "overwrite" | "saveAs";
  name: string;
  onClose: () => void;
  onModeChange: (mode: "overwrite" | "saveAs") => void;
  onNameChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const returnFocus = useRef<HTMLElement | null>(null);
  const canOverwrite = Boolean(activeUserTemplate);
  const nameValidation = validateTemplateName(name);
  const canSubmit = mode === "overwrite" ? canOverwrite : !nameValidation.error;

  return (
    <Dialog.Root open={open} onOpenChange={(open) => { if (!open && !isSaving) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="radix-dialog-overlay fixed inset-0 z-[100] bg-[var(--tt-scrim)]" />
        <Dialog.Content className="radix-dialog-content fixed left-1/2 top-1/2 z-[101] grid max-h-[calc(var(--tt-dvh)-32px)] w-[calc(100%-32px)] max-w-[420px] -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto rounded-[var(--radius-modal)] border border-[var(--tt-line)] bg-[var(--tt-surface)] p-5 shadow-tt-dialog focus:outline-none" onOpenAutoFocus={() => {
          returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }} onCloseAutoFocus={(event) => { event.preventDefault(); returnFocus.current?.focus({ preventScroll: true }); }} onEscapeKeyDown={(event) => { if (isSaving) event.preventDefault(); }} onPointerDownOutside={(event) => { if (isSaving) event.preventDefault(); }}>
        <div className="grid gap-1">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="text-lg font-semibold text-[var(--tt-ink)]">내 템플릿 저장</Dialog.Title>
            <button
              type="button"
              className="-mr-1.5 grid size-11 shrink-0 place-items-center rounded-full text-[var(--tt-ink-soft)] transition hover:bg-[var(--tt-surface-quiet)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] disabled:opacity-50"
              onClick={onClose}
              disabled={isSaving}
              aria-label="닫기"
            >
              <X size={18} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
          <Dialog.Description className="text-sm leading-6 text-[var(--tt-ink-muted)]">{persistenceNotice.browserShort}</Dialog.Description>
        </div>
        <div className="grid min-w-0 gap-3">
          {activeUserTemplate ? (
            <>
              <SaveModeOption checked={mode === "overwrite"} onSelect={() => onModeChange("overwrite")} disabled={isSaving} label="기존 템플릿에 저장" detail={activeUserTemplate.name} />
              <SaveModeOption checked={mode === "saveAs"} onSelect={() => onModeChange("saveAs")} disabled={isSaving} label="다른 이름으로 저장" />
            </>
          ) : null}
          {mode === "saveAs" ? (
            <label className="grid min-w-0 gap-2">
              <span className="text-sm font-semibold text-[var(--tt-ink)]">이름</span>
              <input
                type="text"
                value={name}
                onChange={(event) => onNameChange(event.currentTarget.value)}
                disabled={isSaving}
                placeholder="템플릿 이름"
                maxLength={templateNameMaxLength * 2}
                aria-invalid={Boolean(nameValidation.error)}
                className="tt-mobile-input h-11 w-full min-w-0 rounded-xl border border-[var(--tt-line-strong)] bg-[var(--tt-surface)] px-3 text-base font-medium text-[var(--tt-ink)] outline-none transition focus:border-[var(--tt-focus-ring)] disabled:bg-[var(--tt-surface-faint)] disabled:text-[var(--tt-ink-muted)] sm:text-sm"
              />
              <span className="flex items-start justify-between gap-3 text-xs text-[var(--tt-ink-muted)]">
                <span className={nameValidation.error ? "font-medium text-[var(--tt-ink)]" : ""}>{nameValidation.error ?? ""}</span>
                <span className="tt-numeric shrink-0">{Array.from(name.trim()).length}/{templateNameMaxLength}</span>
              </span>
            </label>
          ) : null}
        </div>
        <div className="flex justify-end gap-2"><button type="button" className="min-h-11 rounded-xl border border-[var(--tt-line-strong)] bg-[var(--tt-surface)] px-4 py-2 text-sm font-semibold text-[var(--tt-ink-soft)]" onClick={onClose} disabled={isSaving}>취소</button><button type="button" className="tt-press min-h-11 rounded-xl bg-[var(--tt-ink)] px-4 py-2 text-sm font-semibold text-[var(--tt-on-ink)] disabled:cursor-not-allowed disabled:opacity-50" onClick={onSubmit} disabled={!canSubmit || isSaving}>{isSaving ? "저장 중…" : "저장"}</button></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SaveModeOption({ checked, onSelect, disabled, label, detail }: { checked: boolean; onSelect: () => void; disabled: boolean; label: string; detail?: string }) {
  return (
    <label className={`flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 ${checked ? "border-[var(--tt-ink)]" : "border-[var(--tt-line)]"}`}>
      <input type="radio" name="save-mode" checked={checked} onChange={onSelect} disabled={disabled} className="accent-[var(--tt-ink)]" />
      <span className="grid min-w-0">
        <span className="text-sm font-semibold text-[var(--tt-ink)]">{label}</span>
        {detail ? <span className="truncate text-xs text-[var(--tt-ink-muted)]">{detail}</span> : null}
      </span>
    </label>
  );
}
