"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import Link from "next/link";
import { ImagePlus, LoaderCircle, X } from "lucide-react";
import { AI_GENERATION_QUALITY } from "@/components/project/aiQuality";
import { fetchAiEngineConfig, type AiEngineConfig } from "@/lib/theme/engineResult/client";
import { MAX_REFERENCES, REFERENCE_ACCEPT } from "@/lib/theme/engineResult/referenceLimits";
import type { AiPromptTemplate } from "@/lib/theme/aiPromptTemplates";
import type { ParticleSource } from "./promptParticles";
import {
  revokeReferenceUrls,
  validateIncomingReferenceFiles,
  type AttachedReference,
} from "./referenceFiles";

export type AiTemplateModalProps = {
  template: AiPromptTemplate;
  busy: boolean;
  error: string | null;
  suppressDismiss?: boolean;
  onClose: () => void;
  onGenerate: (input: {
    concept: string;
    files: File[];
    quality: number;
    styleTemplateId?: string;
  }) => Promise<boolean> | boolean;
  onEditPrompt: (payload: {
    template: AiPromptTemplate;
    prompt: string;
    files: File[];
    source: ParticleSource;
  }) => void;
};

type BillingState =
  | { status: "loading" }
  | { status: "loaded"; billing: AiEngineConfig["billing"] }
  | { status: "error" };

export default function AiTemplateModal({
  template,
  busy,
  error,
  suppressDismiss = false,
  onClose,
  onGenerate,
  onEditPrompt,
}: AiTemplateModalProps) {
  const [prompt, setPrompt] = useState(template.promptKo);
  const [attachments, setAttachments] = useState<AttachedReference[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [billingState, setBillingState] = useState<BillingState>({ status: "loading" });

  const backdropPressRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previewImageRef = useRef<HTMLImageElement>(null);
  const previewFrameRef = useRef<HTMLDivElement>(null);
  const attachmentsRef = useRef<AttachedReference[]>([]);
  attachmentsRef.current = attachments;

  useEffect(() => {
    setPrompt(template.promptKo);
    setValidationError(null);
  }, [template.id, template.promptKo]);

  useEffect(() => {
    return () => {
      revokeReferenceUrls(attachmentsRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setBillingState({ status: "loading" });
    void fetchAiEngineConfig()
      .then((config) => {
        if (active) setBillingState({ status: "loaded", billing: config.billing ?? null });
      })
      .catch(() => {
        if (active) setBillingState({ status: "error" });
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    textareaRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = previousOverflow;
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || busy || suppressDismiss) return;
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose, suppressDismiss]);

  const addFiles = useCallback((incoming: File[]) => {
    const result = validateIncomingReferenceFiles(incoming, attachmentsRef.current.length);
    if (result.accepted.length > 0) {
      setAttachments((prev) => [...prev, ...result.accepted]);
    }
    setValidationError(result.error);
  }, []);

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
    setValidationError(null);
  }, []);

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files ? Array.from(event.target.files) : [];
    addFiles(selected);
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    if (busy) return;
    addFiles(Array.from(event.dataTransfer.files ?? []));
  };

  const trimmedPrompt = prompt.trim();
  const canGenerate = trimmedPrompt.length > 0 && !busy;
  const displayError = validationError ?? error;

  const billing = billingState.status === "loaded" ? billingState.billing : null;
  const isInsufficientCredits = Boolean(billing && billing.credits < billing.generateCost);

  const handleGenerateClick = () => {
    if (!canGenerate) return;
    void onGenerate({
      concept: trimmedPrompt,
      files: attachments.map((item) => item.file),
      quality: AI_GENERATION_QUALITY,
      ...(template.styleTemplateId ? { styleTemplateId: template.styleTemplateId } : {}),
    });
  };

  const handleEditPromptClick = () => {
    if (busy) return;
    const image = previewImageRef.current;
    const anchor = image ?? previewFrameRef.current;
    const rect = anchor?.getBoundingClientRect() ?? new DOMRect(0, 0, 1, 1);
    onEditPrompt({
      template,
      prompt: trimmedPrompt.length > 0 ? prompt : template.promptKo,
      files: attachments.map((item) => item.file),
      source: { image, rect },
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-[var(--tt-scrim)] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-template-modal-title"
      onPointerDown={(event) => {
        backdropPressRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && backdropPressRef.current && !busy && !suppressDismiss) onClose();
      }}
    >
      <section className="grid max-h-[min(92dvh,760px)] w-full max-w-2xl grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-[28px] bg-[var(--tt-surface)] shadow-tt-dialog sm:rounded-[32px]">
        <header className="flex items-start justify-between gap-3 border-b border-[var(--tt-line)] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wide text-[var(--tt-ink-muted)]">AI 테마 생성 템플릿</p>
            <h2
              id="ai-template-modal-title"
              className="mt-0.5 truncate font-[var(--font-display)] text-xl font-semibold leading-tight text-[var(--tt-ink)] sm:text-2xl"
            >
              {template.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="닫기"
            className="grid size-10 shrink-0 place-items-center rounded-full text-[var(--tt-ink-soft)] transition hover:bg-[var(--tt-surface-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] disabled:opacity-50"
          >
            <X className="size-5" strokeWidth={2.2} aria-hidden="true" />
          </button>
        </header>

        <div className="grid min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          <div className="grid min-w-0 gap-5 sm:grid-cols-[220px_minmax(0,1fr)] sm:items-start sm:gap-6">
            <div className="grid min-w-0 gap-2">
              <div
                ref={previewFrameRef}
                className="relative mx-auto aspect-square w-full max-w-[200px] overflow-hidden rounded-[20px] border border-[var(--tt-line)] bg-[var(--tt-surface-quiet)] sm:max-w-none"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={previewImageRef}
                  src={template.thumbnail}
                  alt={`${template.title} 스타일 미리보기`}
                  className="size-full object-cover"
                />
              </div>
              <p className="text-center text-xs font-medium text-[var(--tt-ink-muted)] sm:text-left">
                스타일은 그대로 두고 주인공만 바꿀 수 있어요
              </p>
            </div>

            <div className="grid min-w-0 gap-5">
              <div className="grid min-w-0 gap-2">
                <label
                  htmlFor="ai-template-subject-input"
                  className="text-sm font-bold text-[var(--tt-ink)]"
                >
                  주인공·분위기
                </label>
                <textarea
                  ref={textareaRef}
                  id="ai-template-subject-input"
                  rows={3}
                  maxLength={500}
                  value={prompt}
                  disabled={busy}
                  onChange={(event) => {
                    setPrompt(event.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder="예: 강아지 대신 고양이, 내 캐릭터로 바꿔 보세요"
                  className="w-full min-w-0 resize-none rounded-[16px] border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] px-3.5 py-3 text-sm font-medium leading-6 text-[var(--tt-ink)] placeholder:text-[var(--tt-ink-muted)] transition focus:border-[var(--tt-focus-ring)] focus:bg-[var(--tt-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--tt-focus-ring)]/20 disabled:opacity-60"
                />
                <p className="text-xs leading-5 text-[var(--tt-ink-muted)]">
                  기본 문구의 &ldquo;{template.subjectHighlight}&rdquo;를 고양이·내 캐릭터 등으로 바로 바꿔 보세요.
                </p>
              </div>

              <div
                className={`grid min-w-0 gap-2.5 rounded-[18px] border border-dashed p-3.5 transition ${
                  isDragOver
                    ? "border-[var(--tt-ink)] bg-[var(--tt-surface-quiet)]"
                    : "border-[var(--tt-line-strong)] bg-[var(--tt-surface-faint)]"
                }`}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (!busy) setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[var(--tt-ink)]">
                      참고 사진 <span className="text-xs font-medium text-[var(--tt-ink-muted)]">(선택)</span>
                    </p>
                    <p className="mt-0.5 text-xs leading-5 text-[var(--tt-ink-muted)]">
                      내 사진이나 캐릭터를 넣으면 더 잘 반영돼요.
                    </p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={REFERENCE_ACCEPT}
                    multiple
                    className="hidden"
                    onChange={handleFileInputChange}
                    disabled={busy || attachments.length >= MAX_REFERENCES}
                  />
                  <button
                    type="button"
                    disabled={busy || attachments.length >= MAX_REFERENCES}
                    onClick={() => fileInputRef.current?.click()}
                    className="tt-press inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--tt-line)] bg-[var(--tt-surface)] px-3 py-1.5 text-xs font-bold text-[var(--tt-ink)] transition hover:border-[var(--tt-line-strong)] hover:bg-[var(--tt-surface-quiet)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] disabled:opacity-50"
                  >
                    <ImagePlus className="size-3.5" aria-hidden="true" />
                    사진 추가 ({attachments.length}/{MAX_REFERENCES})
                  </button>
                </div>

                {attachments.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {attachments.map((item) => (
                      <div
                        key={item.id}
                        className="relative size-14 shrink-0 overflow-hidden rounded-[var(--tt-radius-control)] border border-[var(--tt-line)] bg-[var(--tt-surface)]"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={item.previewUrl} alt={item.file.name} className="size-full object-cover" />
                        <button
                          type="button"
                          aria-label={`${item.file.name} 제거`}
                          onClick={() => removeAttachment(item.id)}
                          disabled={busy}
                          className="absolute right-0.5 top-0.5 z-10 grid size-5 place-items-center rounded-full bg-[#ef4444] text-white shadow-sm ring-2 ring-white transition hover:bg-[#dc2626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ef4444] disabled:opacity-50 after:absolute after:left-1/2 after:top-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-['']"
                        >
                          <X className="size-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              {displayError ? (
                <p
                  role="alert"
                  className="rounded-[12px] bg-[var(--color-error-container)] px-3 py-2 text-xs font-bold text-[var(--color-on-error-container)]"
                >
                  {displayError}
                </p>
              ) : null}

              <div className="grid gap-2.5 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs font-medium text-[var(--tt-ink-muted)]">
                  <span>
                    {billing
                      ? billing.generateCost === 0
                        ? "무료로 바로 생성할 수 있어요."
                        : `생성 예상 ${billing.generateCost}크레딧 · 보유 ${billing.credits}크레딧`
                      : "생성 실패 시 예약된 크레딧은 자동 환불돼요."}
                  </span>
                  {isInsufficientCredits ? (
                    <Link
                      href="/credits?entry=ai_template_modal"
                      className="font-bold text-[var(--tt-ink)] underline underline-offset-4"
                    >
                      크레딧 충전
                    </Link>
                  ) : null}
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={!canGenerate}
                    onClick={handleGenerateClick}
                    className="tt-press inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--tt-ink)] px-4 py-2.5 text-sm font-bold text-[var(--tt-on-ink)] transition hover:bg-[var(--tt-ink-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] disabled:opacity-50"
                  >
                    {busy ? (
                      <>
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        생성 준비 중
                      </>
                    ) : (
                      "바로 생성하기"
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleEditPromptClick}
                    className="tt-press inline-flex min-h-11 w-full items-center justify-center rounded-full border border-[var(--tt-line-strong)] bg-[var(--tt-surface)] px-4 py-2.5 text-sm font-bold text-[var(--tt-ink)] transition hover:bg-[var(--tt-surface-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)] disabled:opacity-50"
                  >
                    프롬프트 직접 수정하기
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
