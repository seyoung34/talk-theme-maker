"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { ArrowUp, LoaderCircle, Plus, X } from "lucide-react";
import { MotionConfig, motion, useReducedMotion } from "motion/react";
import { AiBillingPopover } from "@/components/project/AiBillingPopover";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";
import { AI_GENERATION_QUALITY } from "@/components/project/aiQuality";
import TemplateVisualPreview from "@/components/template/TemplateVisualPreview";
import { useKeyboardGeometry } from "@/components/runtime/useKeyboardOpen";
import { spring } from "@/lib/motion";
import { REFERENCE_ACCEPT } from "@/lib/theme/engineResult/referenceLimits";
import type { TemplatePreviewVisual } from "@/lib/theme/systemTemplates/preview";
import type { ThemePlatform } from "@/lib/theme/types";
import type { AiPromptTemplate } from "@/lib/theme/aiPromptTemplates";

import {
  validateIncomingReferenceFiles,
  type AttachedReference,
} from "./referenceFiles";

export type TemplateAiSuggestion = {
  id: string;
  title: string;
  visual: TemplatePreviewVisual;
};

export type TemplateAiPromptBarProps = {
  templateSelection?: {
    template: AiPromptTemplate;
    revision: number;
    source?: DOMRect;
  };
  initialConcept?: string;
  platform: ThemePlatform;
  busy: boolean;
  error: string | null;
  suggestions: TemplateAiSuggestion[];
  onConceptChange: (concept: string) => void;
  onSubmit: (input: { concept: string; files: File[]; quality: number; styleTemplateId?: string; card?: AiPromptTemplate }) => Promise<boolean> | boolean;
  onOpenSuggestion: (id: string) => void;
};

const MAX_TEXTAREA_HEIGHT_PX = 108;

export default function TemplateAiPromptBar({
  templateSelection,
  initialConcept = "",
  platform,
  busy,
  error,
  suggestions,
  onConceptChange,
  onSubmit,
  onOpenSuggestion,
}: TemplateAiPromptBarProps) {
  const reducedMotion = useReducedMotion();
  const keyboard = useKeyboardGeometry();
  const panelRef = useRef<HTMLElement>(null);
  const chipRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      document.body.style.setProperty("--template-composer-height", panel.offsetHeight + "px");
    });
    observer.observe(panel);
    return () => {
      observer.disconnect();
      document.body.style.removeProperty("--template-composer-height");
    };
  }, []);
  const [concept, setConcept] = useState(initialConcept);
  const [removedRevision, setRemovedRevision] = useState<number>();
  const selectedCard = templateSelection?.revision === removedRevision ? undefined : templateSelection?.template;
  const styleTemplateId = selectedCard?.styleTemplateId;
  const [attachments, setAttachments] = useState<AttachedReference[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const attachmentsRef = useRef<AttachedReference[]>([]);
  attachmentsRef.current = attachments;

  useEffect(() => {
    return () => {
      for (const item of attachmentsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const syncTextareaHeight = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT_PX);
    el.style.height = `${nextHeight}px`;
  }, []);

  const initialReported = useRef(false);
  useLayoutEffect(() => {
    if (!selectedCard) return;
    textareaRef.current?.focus({ preventScroll: true });
    const source = templateSelection?.source;
    const chip = chipRef.current;
    const image = chip?.querySelector("img");
    if (!source || !chip || !image?.animate || reducedMotion || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    // Animate the destination image itself so it stays anchored as the keyboard opens.
    const target = image.getBoundingClientRect();
    if (!source.width || !source.height || !target.width || !target.height) return;
    const dx = source.left - target.left;
    const dy = source.top - target.top;
    const flight = image.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${source.width / target.width}, ${source.height / target.height})` },
      { transform: "none" },
    ], { duration: 380, easing: "cubic-bezier(.22,.7,.25,1)" });
    chip.dataset.styleFlight = "";
    const reveal = () => { delete chip.dataset.styleFlight; };
    flight.onfinish = flight.oncancel = reveal;
    return () => {
      flight.cancel();
      reveal();
    };
  }, [selectedCard, templateSelection, reducedMotion]);
  useEffect(() => { syncTextareaHeight(textareaRef.current); }, [concept, syncTextareaHeight]);
  useEffect(() => {
    if (!initialConcept || initialReported.current) return;
    initialReported.current = true;
    setConcept(initialConcept);
    onConceptChange(initialConcept);
    syncTextareaHeight(textareaRef.current);
  }, [initialConcept, onConceptChange, syncTextareaHeight]);
  const addFiles = useCallback((incoming: File[]) => {
    const { accepted, error } = validateIncomingReferenceFiles(incoming, attachmentsRef.current.length);
    if (accepted.length > 0) {
      setAttachments((prev) => [...prev, ...accepted]);
    }
    setValidationError(error);
  }, []);

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
    setValidationError(null);
  }, []);

  const clearAllInputs = useCallback(() => {
    setRemovedRevision(templateSelection?.revision);
    setConcept("");
    onConceptChange("");
    setAttachments((prev) => {
      for (const item of prev) URL.revokeObjectURL(item.previewUrl);
      return [];
    });
    setValidationError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }, [onConceptChange, templateSelection]);

  const handleConceptChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const next = event.target.value;
    setConcept(next);
    onConceptChange(next);
    if (validationError) setValidationError(null);
    syncTextareaHeight(event.currentTarget);
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files ? Array.from(event.target.files) : [];
    addFiles(selected);
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    if (busy) return;
    const dropped = Array.from(event.dataTransfer.files ?? []);
    addFiles(dropped);
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (busy) return;
    const items = Array.from(event.clipboardData?.items ?? []);
    const pastedImages: File[] = [];
    for (const item of items) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) pastedImages.push(file);
      }
    }
    if (pastedImages.length > 0) {
      event.preventDefault();
      addFiles(pastedImages);
    }
  };

  const submitPrompt = async () => {
    const trimmed = concept.trim() || (attachments.length ? "첨부한 사진의 캐릭터로 테마 만들어줘" : "");
    if (!trimmed || busy) return;
    setDismissedError(null);
    setValidationError(null);
    const ok = await onSubmit({
      concept: trimmed,
      ...(selectedCard ? { card: selectedCard } : {}),
      ...(styleTemplateId ? { styleTemplateId } : {}),
      quality: AI_GENERATION_QUALITY,
      files: attachments.map((item) => item.file),
    });
    if (ok) {
      trackAiInteraction("ai_prompt_submitted", { platform, has_references: attachments.length > 0, reference_count: attachments.length,
        ...(selectedCard ? { template_key: selectedCard.id } : {}), ...(styleTemplateId ? { style_template_id: styleTemplateId } : {}),
        prompt_edited: selectedCard ? trimmed !== selectedCard.promptKo : false });
      clearAllInputs();
    }
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitPrompt();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey) return;
    if (window.matchMedia?.("(max-width: 639px), (pointer: coarse)").matches) return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    void submitPrompt();
  };

  const displayError = validationError ?? error;
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  const canSubmit = (concept.trim().length > 0 || attachments.length > 0) && !busy;

  return (
    <MotionConfig reducedMotion="user">
      <motion.section
        aria-label="한 줄로 테마 만들기"
        ref={panelRef}
        className="fixed flex flex-col-reverse inset-x-3 bottom-[calc(var(--app-tab-bar-height,0px)+12px+env(safe-area-inset-bottom))] z-30 mx-auto max-w-[680px] transition-[bottom] duration-200 ease-out motion-reduce:transition-none"
        style={{ bottom: keyboard ? keyboard.inset + 8 : undefined }}
      >
        <form
          onSubmit={handleFormSubmit}
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className={`tt-prompt-form relative border bg-[var(--tt-surface)] px-2 sm:px-3 py-2.5 transition-[border-radius,border-color,box-shadow] duration-[var(--em)] motion-reduce:transition-none ease-[var(--tt-ease-layout)] focus-within:border-[var(--tt-focus-ring)] focus-within:ring-2 focus-within:ring-[var(--tt-focus-ring)]/25 ${
            isDragOver ? "border-tt-ink" : "border-tt-line"
          } rounded-[24px] shadow-xl shadow-black/10`}
        >
          {selectedCard || attachments.length > 0 ? (
            <div className="mb-1 flex flex-wrap items-center gap-2 px-1">
              {selectedCard && (
                <div className="flex max-w-full items-center gap-2">
                  <div ref={chipRef} key={templateSelection?.revision}
                    className="relative size-16 shrink-0 sm:size-[72px] rounded-tt-control border border-tt-line">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={selectedCard.thumbnail} alt={selectedCard.title} className="size-full origin-top-left rounded-[inherit] object-cover" />
                    <span className="absolute bottom-0.5 left-0.5 rounded bg-black/70 px-1 text-[10px] font-bold text-white">스타일</span>
                    <button type="button" aria-label="스타일 제거" disabled={busy} onClick={() => setRemovedRevision(templateSelection?.revision)}
                      className="absolute right-0.5 top-0.5 grid size-6 place-items-center rounded-full bg-black/70 text-white after:absolute after:right-0 after:top-0 after:size-11">
                      <X size={14} />
                    </button>
                  </div>
                  <span className="min-w-0 truncate text-xs font-bold text-tt-ink">{selectedCard.title}</span>
                </div>
              )}
              {attachments.map((item) => (
                <div
                  key={item.id}
                  className="relative size-16 sm:size-[72px] overflow-hidden rounded-[var(--tt-radius-control)] border border-[var(--tt-line)] bg-[var(--tt-surface-faint)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.previewUrl} alt={item.file.name} className="size-full object-cover" />
                  <button
                    type="button"
                    aria-label={`${item.file.name} 제거`}
                    onClick={() => removeAttachment(item.id)}
                    disabled={busy}
                    className="absolute right-0.5 top-0.5 z-10 grid size-6 after:absolute after:right-0 after:top-0 after:size-11 after:content-[''] place-items-center rounded-full bg-black/70 text-white shadow-sm ring-2 ring-white transition hover:bg-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:opacity-50"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
              {selectedCard && attachments.length > 0 ? (
                <p className="w-full text-[11px] leading-4 text-[var(--tt-ink-muted)]">첨부한 사진도 이 스타일로 새로 그려요</p>
              ) : null}
            </div>
          ) : null}

            <textarea
              ref={textareaRef}
              rows={1}
              maxLength={500}
              value={concept}
              disabled={busy}
              aria-label="테마 컨셉"
              placeholder={selectedCard ? "원하는 테마 설명이나 사진을 추가하세요" : "분위기나 스타일을 적거나 사진 1장을 넣어 보세요"}
              onChange={handleConceptChange}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              className="tt-prompt-input tt-wrap block px-2 w-full max-h-[108px] min-h-9 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-base font-medium leading-6 text-[var(--tt-ink)] placeholder:text-[var(--tt-ink-muted)] focus:outline-none disabled:opacity-60"
            />
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept={REFERENCE_ACCEPT}
              multiple
              className="hidden"
              onChange={handleFileInputChange}
              disabled={busy}
            />
            <button
              type="button"
              aria-label="참고 사진 첨부"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="tt-press grid size-11 sm:size-9 shrink-0 place-items-center rounded-full bg-[var(--tt-surface-faint)] text-[var(--tt-ink)] transition hover:bg-[var(--tt-surface-quiet)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] disabled:opacity-50"
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>

            <span className="flex-1" />
            <AiBillingPopover fetchOnOpen context="template" />
            <button
              type="submit"
              aria-label="AI로 테마 만들기"
              aria-busy={busy}
              disabled={!canSubmit}
              className={`tt-press grid size-11 sm:size-9 shrink-0 place-items-center rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] ${
                canSubmit
                  ? "bg-[var(--tt-ink)] text-[var(--tt-on-ink)] hover:bg-[var(--tt-ink-soft)]"
                  : "bg-[var(--tt-surface-quiet)] text-[var(--tt-ink-muted)]"
              }`}
            >
              {busy ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowUp className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </form>
        {displayError && dismissedError !== displayError ? (
          <div role="alert" className="mb-2 flex items-center gap-2 rounded-[var(--tt-radius-control)] bg-[var(--color-error-container)] pl-4 text-sm font-medium text-[var(--color-on-error-container)]">
            <span className="min-w-0 flex-1 py-2 leading-6">{displayError}</span>
            <button type="button" aria-label="오류 알림 닫기" className="grid size-11 shrink-0 place-items-center" onClick={() => setDismissedError(displayError)}><X className="size-4" aria-hidden="true" /></button>
          </div>
        ) : null}

        {suggestions.length > 0 ? (
          <div className="mb-3 rounded-tt-panel bg-tt-surface p-2 shadow-tt-card">
            <p className="mb-2 text-center text-xs font-semibold text-[var(--tt-ink-muted)]">
              비슷한 템플릿
            </p>
            <div className="flex flex-nowrap overflow-x-auto overscroll-x-contain sm:flex-wrap items-center sm:justify-center gap-2">
              {suggestions.slice(0, 3).map((item, index) => (
                <motion.button
                  key={item.id}
                  type="button"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...spring.quick, delay: index * 0.04 }}
                  onClick={() => onOpenSuggestion(item.id)}
                  className="tt-press flex shrink-0 items-center gap-2.5 rounded-[var(--tt-radius-control)] border border-[var(--tt-line)] bg-[var(--tt-surface)] p-1.5 pr-3 text-left transition hover:border-[var(--tt-line-strong)] hover:bg-[var(--tt-surface-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
                >
                  <span className="size-12 shrink-0 overflow-hidden rounded-[8px] border border-[var(--tt-line)]">
                    <TemplateVisualPreview visual={item.visual} size="thumb" />
                  </span>
                  <span className="max-w-[160px] truncate text-xs font-bold text-[var(--tt-ink)]">
                    {item.title}
                  </span>
                </motion.button>
              ))}
            </div>
          </div>
        ) : null}
      </motion.section>
    </MotionConfig>
  );
}
