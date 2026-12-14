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
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { AiBillingPopover } from "@/components/project/AiBillingPopover";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";
import { AI_GENERATION_QUALITY } from "@/components/project/aiQuality";
import TemplateVisualPreview from "@/components/template/TemplateVisualPreview";
import { spring } from "@/lib/motion";
import {
  MAX_REFERENCES,
  MAX_REFERENCE_BYTES,
  REFERENCE_ACCEPT,
  REFERENCE_TYPES,
} from "@/lib/theme/engineResult/referenceLimits";
import type { TemplatePreviewVisual } from "@/lib/theme/systemTemplates/preview";
import type { ThemePlatform } from "@/lib/theme/types";
import type { AiPromptTemplate } from "@/lib/theme/aiPromptTemplates";

import { startPromptParticles, type ParticleSource } from "./promptParticles";

export type TemplateAiSuggestion = {
  id: string;
  title: string;
  visual: TemplatePreviewVisual;
};

export type TemplateAiPromptBarProps = {
  templateSelection?: { template: AiPromptTemplate; revision: number; origin?: { x: number; y: number }; source?: ParticleSource };
  initialConcept?: string;
  platform: ThemePlatform;
  busy: boolean;
  error: string | null;
  suggestions: TemplateAiSuggestion[];
  onConceptChange: (concept: string) => void;
  onSubmit: (input: { concept: string; files: File[]; quality: number; styleTemplateId?: string }) => Promise<boolean> | boolean;
  onOpenSuggestion: (id: string) => void;
};

type AttachedReference = {
  id: string;
  file: File;
  previewUrl: string;
};

const MAX_TEXTAREA_HEIGHT_PX = 160;
const CONCEPT_EXAMPLES = ["비 오는 날 창가에서 졸고 있는 치즈 고양이, 포근한 파스텔 톤", "달빛 아래 작은 토끼와 보랏빛 밤하늘", "푸른 바다를 헤엄치는 고래, 시원한 여름", "크림색 바탕에 손으로 그린 작은 꽃", "따뜻한 카페의 곰 인형과 커피 한 잔"];

function isAllowedReferenceType(type: string): boolean {
  return (REFERENCE_TYPES as readonly string[]).includes(type);
}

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
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const [focused, setFocused] = useState(false);
  const [subjectHint, setSubjectHint] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [example, setExample] = useState(0);
  useEffect(() => { setExample(Math.floor(Math.random() * CONCEPT_EXAMPLES.length)); }, []);
  const [concept, setConcept] = useState(initialConcept);
  const [styleTemplateId, setStyleTemplateId] = useState<string>();
  const selectedCard = useRef<AiPromptTemplate | undefined>(undefined);
  const conceptRef = useRef(concept);
  conceptRef.current = concept;
  const changeCallback = useRef(onConceptChange);
  changeCallback.current = onConceptChange;
  const [previousConcept, setPreviousConcept] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<AttachedReference[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isMultiline, setIsMultiline] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    if (focused || concept || busy || reducedMotion) return;
    const timer = window.setInterval(() => setExample((index) => (index + 1) % CONCEPT_EXAMPLES.length), 6000);
    return () => window.clearInterval(timer);
  }, [focused, concept, busy, reducedMotion]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const syncMirrorScroll = useCallback(() => {
    if (!textareaRef.current || !mirrorRef.current) return;
    mirrorRef.current.scrollTop = textareaRef.current.scrollTop;
    mirrorRef.current.scrollLeft = textareaRef.current.scrollLeft;
  }, []);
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
    setIsMultiline(el.value.includes("\n") || el.scrollHeight > 44);
  }, []);

  const [selectionRequest, setSelectionRequest] = useState<{ text: string; subject: string } | null>(null);
  const [arrivalText, setArrivalText] = useState<string | null>(null);
  const [subjectMark, setSubjectMark] = useState<{ text: string; subject: string } | null>(null);
  useLayoutEffect(syncMirrorScroll, [subjectMark, syncMirrorScroll]);
  // The mirror shares the textarea's scroll and layout. Keep its fill during
  // the tail of scrollIntoView as the final particles and text arrive.

  const arrivalFrame = useRef<number | null>(null);
  const arrivalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopParticles = useRef<(() => void) | null>(null);
  const arrivalVersion = useRef(0);
  const arrivalInProgress = useRef(false);
  const cancelArrival = useCallback(() => {
    arrivalVersion.current += 1;
    if (arrivalFrame.current !== null) cancelAnimationFrame(arrivalFrame.current);
    if (arrivalTimer.current !== null) clearTimeout(arrivalTimer.current);
    arrivalFrame.current = null;
    arrivalTimer.current = null;
    stopParticles.current?.();
    stopParticles.current = null;
    setArrivalText(null);
    setSelectionRequest(null);
    setSubjectMark(null);
    formRef.current?.classList.remove("tt-prompt-arrival", "tt-prompt-catch");
  }, []);
  useEffect(() => cancelArrival, [cancelArrival]);
  const initialReported = useRef(false);
  useEffect(() => {
    if (!templateSelection) return;
    try {
      if (!localStorage.getItem("tt:subject-hint:v1")) {
        localStorage.setItem("tt:subject-hint:v1", "seen");
        setSubjectHint(true);
      }
    } catch { /* Storage may be unavailable. */ }
    const { promptKo, subjectHighlight } = templateSelection.template;
    const wasStreaming = arrivalInProgress.current;
    cancelArrival();
    const version = arrivalVersion.current;
    arrivalInProgress.current = true;
    if (!wasStreaming && conceptRef.current !== promptKo) {
      setPreviousConcept(conceptRef.current.length ? conceptRef.current : null);
    }
    setStyleTemplateId(templateSelection.template.styleTemplateId);
    selectedCard.current = templateSelection.template;
    setConcept(promptKo);
    changeCallback.current(promptKo);
    setValidationError(null);
    const finish = () => {
      if (version !== arrivalVersion.current) return;
      arrivalFrame.current = null;
      arrivalInProgress.current = false;
      setArrivalText(null);
      setSelectionRequest({ text: promptKo, subject: subjectHighlight });
    };
    if (reducedMotionRef.current || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      textareaRef.current?.scrollIntoView?.({ behavior: "instant", block: "center" });
      // React commits the final controlled value before selecting its subject.
      arrivalFrame.current = requestAnimationFrame(finish);
      return cancelArrival;
    }
    setArrivalText(conceptRef.current);
    const catchAndStream = () => {
      if (version !== arrivalVersion.current) return;
      const form = formRef.current;
      if (form) { form.classList.remove("tt-prompt-arrival", "tt-prompt-catch"); void form.offsetWidth; form.classList.add("tt-prompt-arrival", "tt-prompt-catch"); }
      const start = performance.now();
      const stream = (now: number) => {
        if (version !== arrivalVersion.current) return;
        const progress = Math.min(1, (now - start) / 220);
        setArrivalText(promptKo.slice(0, Math.max(1, Math.round(promptKo.length * progress))));
        if (progress < 1) arrivalFrame.current = requestAnimationFrame(stream);
        else arrivalFrame.current = requestAnimationFrame(finish);
      };
      arrivalFrame.current = requestAnimationFrame(stream);
    };
    const source = templateSelection.source ?? (templateSelection.origin ? {
      rect: { left: templateSelection.origin.x, top: templateSelection.origin.y, width: 1, height: 1 },
    } : undefined);
    if (source) stopParticles.current = startPromptParticles(source, templateSelection.template.id, () => formRef.current?.getBoundingClientRect());
    textareaRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    arrivalTimer.current = setTimeout(catchAndStream, 200);

    return cancelArrival;
  }, [templateSelection, cancelArrival]);
  useLayoutEffect(() => {
    const input = textareaRef.current;
    if (!selectionRequest || !input || input.value !== selectionRequest.text) return;
    setSelectionRequest(null);
    input.focus({ preventScroll: true });
    const start = selectionRequest.text.indexOf(selectionRequest.subject);
    if (start >= 0) {
      input.setSelectionRange(start, start + selectionRequest.subject.length);
      if (!reducedMotion) setSubjectMark(selectionRequest);
    }
  }, [selectionRequest, arrivalText, concept, reducedMotion]);
  useEffect(() => { syncTextareaHeight(textareaRef.current); }, [arrivalText, concept, syncTextareaHeight]);
  useEffect(() => {
    if (!initialConcept || initialReported.current) return;
    initialReported.current = true;
    setConcept(initialConcept);
    onConceptChange(initialConcept);
    syncTextareaHeight(textareaRef.current);
  }, [initialConcept, onConceptChange, syncTextareaHeight]);
  const addFiles = useCallback((incoming: File[]) => {
    if (incoming.length === 0) return;

    const current = attachmentsRef.current;
    let remainingSlots = MAX_REFERENCES - current.length;
    if (remainingSlots <= 0) {
      setValidationError(`참고 사진은 최대 ${MAX_REFERENCES}장까지 첨부할 수 있어요.`);
      return;
    }

    const accepted: AttachedReference[] = [];
    let rejectedReason: string | null = null;

    for (const file of incoming) {
      if (!isAllowedReferenceType(file.type)) {
        rejectedReason = "PNG, JPEG, WebP 이미지만 첨부할 수 있어요.";
        continue;
      }
      if (file.size > MAX_REFERENCE_BYTES) {
        rejectedReason = "참고 사진은 장당 10MB 이하만 첨부할 수 있어요.";
        continue;
      }
      if (remainingSlots <= 0) {
        rejectedReason = `참고 사진은 최대 ${MAX_REFERENCES}장까지 첨부할 수 있어요.`;
        break;
      }
      remainingSlots -= 1;
      accepted.push({
        id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (accepted.length > 0) {
      setAttachments((prev) => [...prev, ...accepted]);
    }
    setValidationError(rejectedReason);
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
    selectedCard.current = undefined;
    cancelArrival();
    arrivalInProgress.current = false;
    setPreviousConcept(null);
    setStyleTemplateId(undefined);
    setConcept("");
    onConceptChange("");
    setAttachments((prev) => {
      for (const item of prev) URL.revokeObjectURL(item.previewUrl);
      return [];
    });
    setValidationError(null);
    setIsMultiline(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }, [onConceptChange, cancelArrival]);

  const handleConceptChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    cancelArrival();
    arrivalInProgress.current = false;
    setSubjectHint(false);
    const next = event.target.value;
    if (!next.trim()) setStyleTemplateId(undefined);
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
    setSubjectHint(false);
    const trimmed = concept.trim();
    if (!trimmed || busy) return;
    setDismissedError(null);
    setValidationError(null);
    const ok = await onSubmit({
      concept: trimmed,
      ...(styleTemplateId ? { styleTemplateId } : {}),
      quality: AI_GENERATION_QUALITY,
      files: attachments.map((item) => item.file),
    });
    if (ok) {
      trackAiInteraction("ai_prompt_submitted", { platform, has_references: attachments.length > 0, reference_count: attachments.length,
        ...(selectedCard.current ? { template_key: selectedCard.current.id } : {}), ...(styleTemplateId ? { style_template_id: styleTemplateId } : {}),
        prompt_edited: selectedCard.current ? trimmed !== selectedCard.current.promptKo : false });
      selectedCard.current = undefined;
      clearAllInputs();
    }
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitPrompt();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const editsText = (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) || event.key === "Backspace" || event.key === "Delete";
    if (editsText) {
      const visible = textareaRef.current?.value ?? conceptRef.current;
      cancelArrival();
      arrivalInProgress.current = false;
      setConcept(visible);
      changeCallback.current(visible);
    }
    if (editsText) setSubjectHint(false);
    if (event.key !== "Enter" || event.shiftKey) return;
    if (window.matchMedia?.("(max-width: 639px), (pointer: coarse)").matches) return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    void submitPrompt();
  };

  const expanded = isMultiline || attachments.length > 0;
  const displayError = validationError ?? error;
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  const canSubmit = concept.trim().length > 0 && !busy;

  return (
    <MotionConfig reducedMotion="user">
      <motion.section
        aria-label="한 줄로 테마 만들기"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={spring.panel}
        className="order-0 mx-auto w-full max-w-[760px]"
      >

        <form
          ref={formRef}
          onSubmit={handleFormSubmit}
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          data-expanded={expanded ? "true" : "false"}
          className={`tt-prompt-form relative border bg-[var(--tt-surface)] px-2 sm:px-3 py-2.5 shadow-tt-card transition-[border-radius,border-color,box-shadow] duration-[var(--tt-time-control)] ease-[var(--tt-ease-layout)] focus-within:border-[var(--tt-focus-ring)] focus-within:ring-2 focus-within:ring-[var(--tt-focus-ring)]/25 ${
            expanded ? "rounded-[var(--tt-radius-panel)]" : "rounded-[24px] sm:rounded-[var(--tt-radius-pill)]"
          } ${isDragOver ? "border-[var(--tt-ink)] ring-2 ring-[var(--tt-focus-ring)]/35" : "border-[var(--tt-line)]"}`}
        >
          {attachments.length > 0 ? (
            <div className="mb-2.5 flex flex-wrap items-center gap-2 px-1">
              {attachments.map((item) => (
                <div
                  key={item.id}
                  className="relative size-14 overflow-hidden rounded-[var(--tt-radius-control)] border border-[var(--tt-line)] bg-[var(--tt-surface-faint)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.previewUrl} alt={item.file.name} className="size-full object-cover" />
                  <button
                    type="button"
                    aria-label={`${item.file.name} 제거`}
                    onClick={() => removeAttachment(item.id)}
                    disabled={busy}
                    className="absolute right-0.5 top-0.5 z-10 grid size-5 after:absolute after:left-1/2 after:top-1/2 after:-translate-x-1/2 after:-translate-y-1/2 after:size-11 after:content-[''] place-items-center rounded-full bg-[#ef4444] text-white shadow-sm ring-2 ring-white transition hover:bg-[#dc2626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ef4444] disabled:opacity-50"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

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

            <div className="relative flex min-w-0 flex-1 items-center">
            <AnimatePresence>{!concept && <motion.span key={example} aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.12 }} className="pointer-events-none absolute inset-0 flex items-center whitespace-nowrap overflow-hidden py-1.5 text-base sm:text-sm font-medium leading-6 text-tt-ink-muted">{CONCEPT_EXAMPLES[example]}</motion.span>}</AnimatePresence>
            {subjectMark && <div ref={mirrorRef} aria-hidden="true" className="tt-subject-mirror pointer-events-none absolute inset-0 whitespace-pre-wrap break-words py-1.5 text-base sm:text-sm font-medium leading-6">
              {subjectMark.text.slice(0, subjectMark.text.indexOf(subjectMark.subject))}<mark>{subjectMark.subject}</mark>{subjectMark.text.slice(subjectMark.text.indexOf(subjectMark.subject) + subjectMark.subject.length)}
            </div>}
            <textarea
              ref={textareaRef}
              rows={1}
              maxLength={500}
              value={arrivalText ?? concept}
              disabled={busy}
              aria-label="테마 컨셉"
              onFocus={() => setFocused(true)}
              onBlur={() => { setFocused(false); setSubjectMark(null); }}
              onScroll={syncMirrorScroll}
              onCompositionStart={() => { const visible = textareaRef.current?.value ?? conceptRef.current; cancelArrival(); arrivalInProgress.current = false; setConcept(visible); changeCallback.current(visible); }}
              onChange={handleConceptChange}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              className="tt-prompt-input w-full max-h-[160px] min-h-9 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-base sm:text-sm font-medium leading-6 text-[var(--tt-ink)] placeholder:text-[var(--tt-ink-muted)] focus:outline-none disabled:opacity-60"
            />
            </div>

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
        {subjectHint ? <div role="status" className="flex items-center justify-center gap-2 text-xs font-medium text-tt-ink-muted"><span>주제만 바꿔 보세요</span><button type="button" aria-label="주제 힌트 닫기" className="grid size-11 place-items-center" onClick={() => setSubjectHint(false)}><X size={14} /></button></div> : null}



        {displayError && dismissedError !== displayError ? (
          <p
            role="alert"
            className="fixed inset-x-4 top-36 z-[101] mx-auto max-w-xl rounded-[var(--tt-radius-control)] bg-[var(--color-error-container)] px-3 py-2 text-center text-xs font-bold text-[var(--color-on-error-container)]"
          >
            {displayError}<button type="button" aria-label="오류 알림 닫기" className="ml-3 size-10" onClick={() => setDismissedError(displayError)}>×</button>
          </p>
        ) : null}

        {previousConcept !== null ? (
          <div role="status" className="fixed inset-x-4 bottom-6 z-[100] mx-auto flex max-w-xl items-center gap-3 rounded-[18px] bg-[var(--tt-surface)] px-4 py-3 text-sm font-bold text-[var(--tt-ink)] shadow-tt-card">
            <span className="flex-1">프롬프트를 바꿨어요</span>
            <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => {
              cancelArrival();
              arrivalInProgress.current = false;
              if (templateSelection) trackAiInteraction("ai_template_prompt_undone", { template_key: templateSelection.template.id });
              selectedCard.current = undefined;
              setStyleTemplateId(undefined);
              setConcept(previousConcept);
              changeCallback.current(previousConcept);
              setPreviousConcept(null);
              requestAnimationFrame(() => { syncTextareaHeight(textareaRef.current); textareaRef.current?.focus({ preventScroll: true }); });
            }}>되돌리기</button>
            <button type="button" aria-label="프롬프트 알림 닫기" className="size-11" onClick={() => setPreviousConcept(null)}>×</button>
          </div>
        ) : null}

        {suggestions.length > 0 ? (
          <div className="mt-4">
            <p className="mb-2 text-center text-xs font-bold text-[var(--tt-ink-muted)]">
              바로 시작할 수 있는 비슷한 템플릿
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
                  className="tt-press flex shrink-0 items-center gap-2.5 rounded-[var(--tt-radius-control)] border border-[var(--tt-line)] bg-[var(--tt-surface)] p-1.5 pr-3 text-left shadow-tt-card transition hover:border-[var(--tt-line-strong)] hover:bg-[var(--tt-surface-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"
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
