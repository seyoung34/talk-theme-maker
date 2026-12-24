import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { X } from "lucide-react";
import { templateNameMaxLength, validateTemplateName } from "@/lib/theme/templateName";
import { persistenceNotice } from "@/lib/theme/project/persistenceNotice";

type ActiveUserTemplate = { id: string; name: string; createdAt: number };

export function SaveTemplateDialog({ activeUserTemplate, isSaving, mode, name, onClose, onModeChange, onNameChange, onSubmit }: {
  activeUserTemplate: ActiveUserTemplate | null;
  isSaving: boolean;
  mode: "overwrite" | "saveAs";
  name: string;
  onClose: () => void;
  onModeChange: (mode: "overwrite" | "saveAs") => void;
  onNameChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const [returnFocus] = useState(() => typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const canOverwrite = Boolean(activeUserTemplate);
  const nameValidation = validateTemplateName(name);
  const canSubmit = mode === "overwrite" ? canOverwrite : !nameValidation.error;

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !isSaving) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="tt-dialog-overlay fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm" />
        <Dialog.Content className="tt-dialog-card fixed left-1/2 top-1/2 z-[101] grid max-h-[calc(var(--tt-dvh)-32px)] w-[calc(100%-32px)] max-w-[420px] -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto rounded-[18px] border border-[var(--tt-line)] bg-[var(--tt-surface)] p-5 shadow-xl focus:outline-none" onCloseAutoFocus={(event) => { event.preventDefault(); returnFocus?.focus(); }} onEscapeKeyDown={(event) => { if (isSaving) event.preventDefault(); }} onPointerDownOutside={(event) => { if (isSaving) event.preventDefault(); }}>
        {/*
          닫기를 제목과 같은 줄에 두고 안내문은 그 아래에서 카드 폭을 다 쓴다. 안내문 옆에 글자 버튼을
          세우면 문단이 좁아져 여러 줄로 늘어나는 대신, 버튼 아래는 빈 공간으로 남는다.
        */}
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
          <Dialog.Description className="text-sm leading-6 text-[var(--tt-ink-muted)]">{persistenceNotice.browserDetailed} {persistenceNotice.exportTemporary}</Dialog.Description>
        </div>
        <div className="grid min-w-0 gap-3 [&_input[type=text]]:min-w-0 [&_input[type=text]]:w-full [&_label]:min-w-0 [&_label]:[overflow-wrap:anywhere] [&_label>div]:min-w-0">
          {canOverwrite ? <label className={`grid gap-2 rounded-2xl border px-4 py-3 ${mode === "overwrite" ? "border-[var(--tt-link)] bg-[var(--tt-surface-quiet)]" : "border-[var(--tt-line)] bg-white"}`}><div className="flex items-center gap-3"><input type="radio" name="save-mode" checked={mode === "overwrite"} onChange={() => onModeChange("overwrite")} /><div className="grid gap-0.5"><span className="text-sm font-semibold text-[var(--tt-ink)]">기존 템플릿에 저장</span><span className="text-xs text-[var(--tt-ink-muted)]">{activeUserTemplate?.name}</span></div></div></label> : null}
          <label className={`grid gap-3 rounded-2xl border px-4 py-3 ${mode === "saveAs" ? "border-[var(--tt-link)] bg-[var(--tt-surface-quiet)]" : "border-[var(--tt-line)] bg-white"}`}><div className="flex items-center gap-3"><input type="radio" name="save-mode" checked={mode === "saveAs"} onChange={() => onModeChange("saveAs")} /><span className="text-sm font-semibold text-[var(--tt-ink)]">다른 이름으로 저장</span></div><input type="text" value={name} onChange={(event) => onNameChange(event.currentTarget.value)} disabled={mode !== "saveAs" || isSaving} placeholder="템플릿 이름" maxLength={templateNameMaxLength * 2} aria-invalid={mode === "saveAs" && Boolean(nameValidation.error)} className="h-11 rounded-xl border border-[var(--tt-line-strong)] bg-white px-3 tt-mobile-input text-base font-medium sm:text-sm text-[var(--tt-ink)] outline-none transition focus:border-[var(--tt-focus-ring)] disabled:bg-[var(--tt-surface-faint)] disabled:text-[var(--tt-ink-muted)]" /><div className="flex items-start justify-between gap-3 text-xs"><span className={mode === "saveAs" && nameValidation.error ? "font-semibold text-[var(--tt-ink)]" : "text-[var(--tt-ink-muted)]"}>{mode === "saveAs" ? nameValidation.error ?? "" : ""}</span><span className="shrink-0 text-[var(--tt-ink-muted)]">{Array.from(name.trim()).length}/{templateNameMaxLength}</span></div></label>
        </div>
        <div className="flex justify-end gap-2"><button type="button" className="min-h-11 rounded-xl border border-[var(--tt-line-strong)] bg-white px-4 py-2 text-sm font-semibold text-[var(--tt-ink-soft)]" onClick={onClose} disabled={isSaving}>취소</button><button type="button" className="tt-press min-h-11 rounded-xl bg-[var(--tt-ink)] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" onClick={onSubmit} disabled={!canSubmit || isSaving}>{isSaving ? "저장 중.." : "저장"}</button></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
