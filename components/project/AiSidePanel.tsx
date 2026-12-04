"use client";
import Link from "next/link";
import { buildTemplateHref } from "@/components/template/conceptHandoff";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { trackAiResultAppliedOnce } from "@/lib/analytics/aiFunnel";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  type UIEvent,
} from "react";
import { AlertTriangle, ArrowUp, Check, ChevronDown, Circle, ImagePlus, Loader2, Minus, RotateCcw, X } from "lucide-react";
import type { UseAiJobReturn } from "@/components/project/hooks/useAiJob";
import type {
  ApplyEngineResultOutcome,
  RetryBubbleComposeOutcome,
  UndoAiApplyOutcome,
} from "@/components/project/hooks/useAiResultApply";
import type { BubbleComposeFallback, EngineApplySummary } from "@/lib/theme/engineResult/applyToEditor";
import {
  mapStepNameToKoreanLabel,
  summarizeJobProgress,
  type AiBubbleStructureOption,
} from "@/lib/theme/engineResult/client";
import { MAX_REFERENCES } from "@/lib/theme/engineResult/referenceLimits";

import { chipForSlot, unsupportedTargetGuide } from "@/lib/theme/engineResult/editTargets";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { CanonicalRole } from "@/lib/theme/role/registry";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { ThemePlatform } from "@/lib/theme/types";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { AiRevisionStaged } from "./hooks/useAiJob";
import type { EditableKind } from "@/lib/theme/engineResult/client";
import { AiRevisionCompare } from "./AiRevisionCompare";

const SCROLLBAR_IDLE_MS = 850;

const QUALITY_OPTIONS: ReadonlyArray<{ value: number; label: string; description: string }> = [
  { value: 1, label: "1 · 빠름", description: "빠른 시안 확인용" },
  { value: 2, label: "2 · 표준", description: "균형 잡힌 기본 품질" },
  { value: 3, label: "3 · 정밀", description: "디테일과 완성도 강화" },
  { value: 4, label: "4 · 최고", description: "가장 정교한 결과물" },
];

const BUBBLE_OPTIONS: ReadonlyArray<{ value: AiBubbleStructureOption; label: string }> = [
  { value: "auto", label: "자동" },
  { value: "separated", label: "분리형" },
  { value: "integrated", label: "일체형" },
];

const ROLE_LABELS: Record<string, string> = {
  bubble_me_1: "나 · 첫 말풍선",
  bubble_me_2: "나 · 이어진 말풍선",
  bubble_you_1: "상대 · 첫 말풍선",
  bubble_you_2: "상대 · 이어진 말풍선",
  tab_icon_friends: "친구",
  tab_icon_friends_focused: "친구",
  tab_icon_chats: "채팅",
  tab_icon_chats_focused: "채팅",
  tab_icon_now: "지금",
  tab_icon_now_focused: "지금",
  tab_icon_shopping: "쇼핑",
  tab_icon_shopping_focused: "쇼핑",
  tab_icon_more: "더보기",
  tab_icon_more_focused: "더보기",
  chat_background: "채팅 배경",
  profile_image_1: "프로필",
  theme_icon: "테마 아이콘",
  main_background: "메인 배경",
  passcode_background: "잠금화면",
  passcode_indicator_1: "잠금 표시 1",
  passcode_indicator_1_checked: "잠금 표시 1",
  passcode_indicator_2: "잠금 표시 2",
  passcode_indicator_2_checked: "잠금 표시 2",
  passcode_indicator_3: "잠금 표시 3",
  passcode_indicator_3_checked: "잠금 표시 3",
  passcode_indicator_4: "잠금 표시 4",
  passcode_indicator_4_checked: "잠금 표시 4",
};

const BUBBLE_ROLES = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const;
const TAB_NAMES = ["friends", "chats", "now", "shopping", "more"] as const;
const INDICATOR_NUMBERS = [1, 2, 3, 4] as const;
const TRAILING_ROLES = ["chat_background", "profile_image_1", "theme_icon", "main_background", "passcode_background"] as const;

type ImagePreview = { url: string; label: string };

function useScrollbarActivity() {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return useCallback((event: UIEvent<HTMLElement>) => {
    const element = event.currentTarget;
    if (timerRef.current) clearTimeout(timerRef.current);
    element.classList.add("tt-scrollbar-visible");
    timerRef.current = setTimeout(() => {
      element.classList.remove("tt-scrollbar-visible");
      timerRef.current = null;
    }, SCROLLBAR_IDLE_MS);
  }, []);
}

function AssetPreviewDialog({ image, onClose }: { image: ImagePreview; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="tt-ai-preview-dialog"
      aria-label={image.label}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <figure className="tt-ai-preview-figure">
        <figcaption>{image.label}</figcaption>
        <button
          type="button"
          className="tt-ai-preview-close"
          aria-label="이미지 닫기"
          onClick={() => dialogRef.current?.close()}
        >
          <X size={18} aria-hidden="true" />
        </button>
        {failed ? (
          <p role="status">이미지를 열 수 없습니다.</p>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={image.url} alt={image.label} onError={() => setFailed(true)} />
        )}
      </figure>
    </dialog>
  );
}

function AssetThumbnail({
  url,
  label,
  onOpen,
}: {
  url?: string;
  label: string;
  onOpen: (image: ImagePreview) => void;
}) {
  const [failedUrl, setFailedUrl] = useState("");
  const content = (
    <span className="tt-ai-gallery-thumb">
      {!url ? (
        <span>미리보기 없음</span>
      ) : failedUrl === url ? (
        <span>이미지를 열 수 없음</span>
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img key={url} src={url} alt={label} loading="lazy" onError={() => setFailedUrl(url)} />
      )}
    </span>
  );

  return url ? (
    <button
      type="button"
      className="tt-ai-gallery-zoom"
      onClick={() => onOpen({ url, label })}
      aria-label={`${label} 크게 보기`}
    >
      {content}
    </button>
  ) : (
    content
  );
}

function QualityDropdown({
  value,
  onChange,
}: {
  value: number;
  onChange: (next: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selected = QUALITY_OPTIONS.find((option) => option.value === value) ?? QUALITY_OPTIONS[1];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label="품질"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="tt-press inline-flex h-7 items-center gap-1 rounded-full border border-tt-line bg-tt-surface px-2.5 text-[11px] font-semibold text-tt-ink hover:bg-tt-surface-quiet"
      >
        <span>{selected.label}</span>
        <ChevronDown size={12} aria-hidden="true" className={open ? "rotate-180 transition-transform" : "transition-transform"} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="품질 선택"
          className="absolute bottom-full left-0 z-30 mb-1.5 min-w-[196px] rounded-2xl border border-tt-line bg-tt-surface p-1.5 shadow-tt-panel"
        >
          {QUALITY_OPTIONS.map((option) => {
            const isSelected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors ${
                  isSelected ? "bg-tt-surface-quiet text-tt-ink" : "text-tt-ink-soft hover:bg-tt-surface-faint hover:text-tt-ink"
                }`}
              >
                <span className="grid gap-0.5">
                  <span className="text-[11px] font-semibold text-tt-ink">{option.label}</span>
                  <span className="text-[10px] text-tt-ink-muted">{option.description}</span>
                </span>
                {isSelected && <Check size={13} aria-hidden="true" className="shrink-0 text-tt-ink" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function renderStepIcon(status: string) {
  if (status === "running") return <Loader2 />;
  if (status === "succeeded") return <Check />;
  if (status === "skipped") return <Minus />;
  if (status === "failed" || status === "interrupted") return <X />;
  return <Circle />;
}

function getStepStatusLabel(status: string): string {
  if (status === "succeeded") return "완료";
  if (status === "running") return "진행 중";
  if (status === "skipped") return "건너뜀";
  if (status === "interrupted") return "중단";
  if (status === "failed") return "실패";
  return "대기";
}

export type AiSidePanelProps = {
  presentation?: "desktop" | "mobile";
  onDirectEdit?: () => void;
  aiProject?: AiProjectState;
  currentRoleDraft?: RoleDraft;
  selectedSlot?: { id: string; role: string; kind: string };
  platform?: ThemePlatform;
  templateId?: ThemeTemplateId;
  onPreviewRevision?: (view: ThemeDraft | null) => void;
  onApplyEngineRevision?: (staged: AiRevisionStaged, options: { overwriteRoles: readonly CanonicalRole[] }) => Promise<ApplyEngineResultOutcome>;
  aiJob: UseAiJobReturn;
  applying: boolean;
  canUndoAiApply: boolean;
  bubbleFallback: BubbleComposeFallback | null;
  lastSummary: EngineApplySummary | null;
  showBubbleStructureOption?: boolean;
  onApplyEngineResult: (
    rawManifest: unknown,
    files: ReadonlyMap<string, Blob>,
    options?: { name?: string },
  ) => Promise<ApplyEngineResultOutcome>;
  onRetryBubbleCompose: () => Promise<RetryBubbleComposeOutcome>;
  onUndoAiApply: () => Promise<UndoAiApplyOutcome>;
};

export function AiSidePanel({
  aiProject, currentRoleDraft, selectedSlot, platform, templateId, onPreviewRevision, onApplyEngineRevision,
  presentation = "desktop", onDirectEdit,
  aiJob,
  applying,
  canUndoAiApply,
  bubbleFallback,
  lastSummary,
  showBubbleStructureOption = false,
  onApplyEngineResult,
  onRetryBubbleCompose,
  onUndoAiApply,
}: AiSidePanelProps) {
  const conceptId = useId();
  const stepsDetailsId = useId();
  const [concept, setConcept] = useState("");
  const [quality, setQuality] = useState<number>(2);
  const [bubbleStructure, setBubbleStructure] = useState<AiBubbleStructureOption>("auto");
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  const [stepsExpanded, setStepsExpanded] = useState(aiJob.isGenerating);
  const [stagedFileUrls, setStagedFileUrls] = useState<Map<string, string>>(new Map());
  const [previewImage, setPreviewImage] = useState<ImagePreview | null>(null);

  const prevGeneratingRef = useRef(aiJob.isGenerating);
  const onScrollActivity = useScrollbarActivity();

  const {
    config,
    configError,
    submittedRequest,
    pollingJobId,
    jobStatus,
    downloading,
    isGenerating,
    error,
    notice,
    staged,
    canRetry,
    submit,
    retry,
    cancel,
    loadFixture,
    markApplied,
    setError,
    setNotice,
  } = aiJob;

  useEffect(() => {
    if (prevGeneratingRef.current !== isGenerating) {
      prevGeneratingRef.current = isGenerating;
      setStepsExpanded(isGenerating);
    }
  }, [isGenerating]);

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [files]);

  useEffect(() => {
    if (!staged) {
      setStagedFileUrls(new Map());
      return;
    }
    const urls = new Map<string, string>();
    for (const [path, blob] of staged.files.entries()) {
      urls.set(path, URL.createObjectURL(blob));
    }
    setStagedFileUrls(urls);
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
    };
  }, [staged]);

  const submitConcept = async () => {
    const pendingConcept = concept.trim();
    if (!pendingConcept || isGenerating || applying) return;
    const effectiveBubble = showBubbleStructureOption ? bubbleStructure : "auto";
    const ok = await submit({
      concept: pendingConcept,
      quality,
      bubbleStructure: effectiveBubble,
      files,
      mode: "create",
    });
    if (ok) {
      setConcept((current) => (current.trim() === pendingConcept ? "" : current));
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitConcept();
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submitConcept();
    }
  };

  const handlePickFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (picked.length === 0) return;
    setFiles((prev) => [...prev, ...picked].slice(0, MAX_REFERENCES));
  };

  const handleRetry = () => {
    if (canRetry) {
      void retry();
      return;
    }
    if (concept.trim()) {
      void submitConcept();
    }
  };

  const handleApplyToEditor = async () => {
    if (!staged) return;
    setError(null);
    setNotice(null);
    const outcome = await onApplyEngineResult(staged.manifest, staged.files, { name: staged.title });
    if (!outcome.ok) {
      const detail = outcome.issues?.[0];
      setError(detail ? `적용하지 못했습니다: ${detail}` : `적용하지 못했습니다 (${outcome.reason}).`);
      return;
    }
    if (staged.source === "engine") trackAiResultAppliedOnce(staged.jobId, { platform: platform ?? "unknown", applied_revision: staged.manifest.revision, has_bubble_fallback: Boolean(outcome.summary.bubbleFallback) });
    markApplied();
    setNotice(
      outcome.summary.bubbleFallback
        ? "테마를 적용했습니다. 말풍선 합성은 실패해 기본 말풍선을 유지했습니다."
        : `테마("${outcome.summary.name}")를 /edit에 적용했습니다.`,
    );
  };

  const handleUndo = async () => {
    setError(null);
    const outcome = await onUndoAiApply();
    if (!outcome.ok) {
      setError("이전 상태로 되돌리지 못했습니다.");
      return;
    }
    setNotice("AI 적용 직전 상태로 되돌렸습니다.");
  };

  const handleRetryBubbleCompose = async () => {
    setError(null);
    const outcome = await onRetryBubbleCompose();
    if (!outcome.ok) {
      const detail = outcome.issues?.[0];
      setError(detail ? `말풍선 재합성 실패: ${detail}` : "말풍선을 다시 합성하지 못했습니다.");
      return;
    }
    setNotice("말풍선을 다시 합성해 적용했습니다.");
  };

  const generatedImages = useMemo(() => {
    const images: Record<string, string> = {};
    if (!staged) return images;
    for (const slot of [...staged.manifest.slots.ios, ...staged.manifest.slots.android]) {
      if (slot.status === "generated" || slot.status === "kit" || slot.status === "code-background") {
        const url = stagedFileUrls.get(slot.assetPath);
        if (url && !images[slot.role]) images[slot.role] = url;
      }
    }
    const bubbles = staged.manifest.bubbles;
    if (bubbles.integrated?.bubbles) {
      for (const item of bubbles.integrated.bubbles) {
        const url = stagedFileUrls.get(item.path);
        if (url) images[item.role] ??= url;
      }
    }
    const mePath = bubbles.characterPath ?? bubbles.integrated?.assetPath;
    const youPath = bubbles.partnerPath ?? bubbles.characterPath ?? bubbles.integrated?.assetPath;
    if (mePath && stagedFileUrls.get(mePath)) {
      images.bubble_me_1 ??= stagedFileUrls.get(mePath)!;
      images.bubble_me_2 ??= stagedFileUrls.get(mePath)!;
    }
    if (youPath && stagedFileUrls.get(youPath)) {
      images.bubble_you_1 ??= stagedFileUrls.get(youPath)!;
      images.bubble_you_2 ??= stagedFileUrls.get(youPath)!;
    }
    return images;
  }, [staged, stagedFileUrls]);

  const visibleBubbles = BUBBLE_ROLES.filter((role) => generatedImages[role]);
  const hasTabs = TAB_NAMES.some((name) => generatedImages[`tab_icon_${name}`]);
  const hasIndicators = INDICATOR_NUMBERS.some((num) => generatedImages[`passcode_indicator_${num}`]);
  const visibleTrailing = TRAILING_ROLES.filter((role) => generatedImages[role]);
  const hasGalleryImages =
    visibleBubbles.length > 0 || hasTabs || hasIndicators || visibleTrailing.length > 0;

  const progressSummary = jobStatus ? summarizeJobProgress(jobStatus) : null;

  const renderPairRow = (roles: string[], selected: boolean) =>
    roles.map((base) => {
      const role = `${base}${selected ? (base.startsWith("tab_icon") ? "_focused" : "_checked") : ""}`;
      const label = `${ROLE_LABELS[role] ?? role} · ${selected ? "선택" : "일반"}`;
      return (
        <div className="flex min-w-0 flex-col gap-1 text-[10px]" key={role} aria-label={label}>
          {generatedImages[role] && (
            <AssetThumbnail url={generatedImages[role]} label={label} onOpen={setPreviewImage} />
          )}
        </div>
      );
    });

  return (
    <div
      className={`tt-ai-drawer tt-auto-scrollbar min-h-0 flex-1 overflow-y-auto ${presentation === "mobile" ? "tt-ai-drawer-mobile" : ""}`}
      onScroll={onScrollActivity}
    >
      {aiProject && currentRoleDraft && platform && templateId && onPreviewRevision && onApplyEngineRevision && <AiFollowupPanel ai={aiProject} current={currentRoleDraft} slot={selectedSlot} platform={platform} templateId={templateId} aiJob={aiJob} applying={applying} onPreview={onPreviewRevision} onApply={onApplyEngineRevision} onDirectEdit={onDirectEdit} />}
      {submittedRequest && (
        <div className="tt-ai-request">
          <div className="tt-ai-request-bubble" tabIndex={0}>
            {submittedRequest.concept}
          </div>
          <time className="tt-ai-request-time" dateTime={submittedRequest.createdAt}>
            {new Date(submittedRequest.createdAt).toLocaleTimeString("ko-KR", {
              hour: "numeric",
              minute: "2-digit",
              hour12: true,
            })}
          </time>
        </div>
      )}

      {staged?.manifest.plan && (
        <section className="tt-ai-reply" aria-label="테마 기획 요약" aria-live="polite">
          <strong>✳ {staged.manifest.plan.titleKo ?? "테마를 이렇게 준비할게요"}</strong>
          {staged.manifest.plan.summaryKo && <p>{staged.manifest.plan.summaryKo}</p>}
        </section>
      )}

      {(isGenerating || jobStatus) && (
        <section className="tt-ai-agent" aria-label="생성 진행 상태">
          <button
            type="button"
            className="tt-ai-agent-heading"
            aria-expanded={stepsExpanded}
            aria-controls={stepsDetailsId}
            onClick={() => setStepsExpanded((prev) => !prev)}
          >
            <span className={`tt-ai-agent-spark ${isGenerating ? "is-active" : ""}`} aria-hidden="true">
              {isGenerating ? <Loader2 size={17} /> : "✳"}
            </span>
            <span className="tt-ai-agent-heading-text">
              <strong aria-live="polite">
                {downloading ? "결과 파일 다운로드 중" : progressSummary?.text ?? "작업 요청 중"}
              </strong>
            </span>
            <ChevronDown className="tt-ai-agent-chevron" aria-hidden="true" />
          </button>

          <div
            id={stepsDetailsId}
            className="tt-ai-agent-details"
            data-expanded={stepsExpanded}
            inert={!stepsExpanded}
            aria-hidden={!stepsExpanded}
          >
            <div>
              {jobStatus && jobStatus.steps.length > 0 && (
                <ol className="tt-ai-agent-steps">
                  {jobStatus.steps.map((step, index) => (
                    <li key={`${step.name}-${index}`} data-status={step.status}>
                      <span className="tt-ai-agent-icon" aria-hidden="true">
                        {renderStepIcon(step.status)}
                      </span>
                      <span className="tt-ai-agent-label">{mapStepNameToKoreanLabel(step.name)}</span>
                      <span className="tt-ai-agent-status">{getStepStatusLabel(step.status)}</span>
                    </li>
                  ))}
                </ol>
              )}

              {pollingJobId && (
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={cancel}
                    className="rounded-full border border-tt-line bg-tt-surface px-2.5 py-1 text-[11px] font-semibold text-tt-ink-soft hover:text-tt-ink"
                  >
                    취소
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {error && (
        <div role="alert" className="tt-ai-reply tt-ai-issue-reply">
          <div className="flex items-start gap-2">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-tt-ink" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <strong>✳ 요청을 완료하지 못했어요</strong>
              <p>{error}</p>
              {aiJob.generationFailure && !isGenerating && <div>
                <p>{aiJob.generationFailure.kind === "safety" ? "이 컨셉으로는 만들 수 없었어요. 다른 분위기의 템플릿으로 바로 시작할 수도 있어요." : "비슷한 분위기의 템플릿으로 바로 시작할 수도 있어요."}</p>
                <Link href={buildTemplateHref(aiJob.submittedRequest?.concept, { safety: aiJob.generationFailure.kind === "safety" })} onClick={() => trackAnalyticsEvent("ai_failure_template_clicked", { failure_kind: aiJob.generationFailure!.kind })}>템플릿 둘러보기</Link>
              </div>}
              {(canRetry || concept.trim()) && !isGenerating && (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="tt-press mt-2 inline-flex items-center gap-1 rounded-full border border-tt-line-strong bg-tt-surface px-2.5 py-1 text-[11px] font-semibold text-tt-ink hover:bg-tt-surface-quiet"
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>재시도</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {notice && (
        <p role="status" className="tt-ai-hint">
          {notice}
        </p>
      )}

      <details open={aiProject ? undefined : true}><summary>{aiProject ? "처음부터 다시 만들기" : "AI 테마 만들기"}</summary>
      <form onSubmit={handleSubmit} className="tt-ai-composer">
        {previews.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {previews.map((src, index) => (
              <figure
                key={src}
                className="relative size-12 overflow-hidden rounded-lg border border-tt-line bg-tt-surface"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={files[index]?.name ?? "참조 사진"} className="size-full object-cover" />
                <button
                  type="button"
                  aria-label={`${files[index]?.name ?? "이미지"} 삭제`}
                  onClick={() => setFiles((prev) => prev.filter((_, itemIndex) => itemIndex !== index))}
                  className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-tt-surface/90 text-tt-ink shadow-sm hover:bg-tt-surface"
                >
                  <X size={10} aria-hidden="true" />
                </button>
              </figure>
            ))}
          </div>
        )}

        <textarea
          id={conceptId}
          aria-label="테마 컨셉"
          value={concept}
          onChange={(event) => setConcept(event.target.value)}
          onKeyDown={handleTextareaKeyDown}
          rows={2}
          maxLength={500}
          placeholder="예: 비 오는 날 창가에서 졸고 있는 치즈 고양이, 포근한 파스텔 톤"
        />

        <div className="tt-ai-composer-bar">
          {files.length < MAX_REFERENCES && (
            <label className="tt-ai-composer-attach tt-press" title="참조 사진 추가 (최대 4장)">
              <ImagePlus size={13} aria-hidden="true" />
              <span>사진</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={handlePickFiles}
                className="sr-only"
              />
            </label>
          )}

          <QualityDropdown value={quality} onChange={setQuality} />

          {showBubbleStructureOption && (
            <select
              aria-label="말풍선 구조"
              value={bubbleStructure}
              onChange={(event) => setBubbleStructure(event.target.value as AiBubbleStructureOption)}
              className="tt-ai-composer-select"
            >
              {BUBBLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}

          <button
            type="submit"
            aria-label="생성 요청"
            title="생성 요청"
            aria-busy={isGenerating}
            disabled={!concept.trim() || isGenerating || applying}
            className="tt-ai-composer-go tt-press"
          >
            {isGenerating ? (
              <Loader2 className="tt-ai-spinner" aria-hidden="true" />
            ) : (
              <ArrowUp aria-hidden="true" />
            )}
          </button>
        </div>
      </form></details>

      {config && !config.engineConfigured && (
        <button
          type="button"
          onClick={loadFixture}
          title={configError ?? undefined}
          disabled={applying || isGenerating}
          className="tt-press mt-3 self-start text-xs font-medium text-tt-ink-soft hover:text-tt-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:opacity-50"
        >
          테스트 픽스처 불러오기
        </button>
      )}

      <hr className="tt-ai-divider" />

      <section className="tt-ai-gallery" aria-label="나만의 테마 에셋">
        <h3 className="tt-ai-gallery-heading">나만의 테마 에셋</h3>

        {staged ? (
          <>
            {hasGalleryImages ? (
              <div className="min-w-0">
                {visibleBubbles.length > 0 && (
                  <div className="tt-ai-gallery-grid" role="region" aria-label="말풍선 이미지" tabIndex={0}>
                    {visibleBubbles.map((role) => (
                      <div key={role} className="tt-ai-gallery-card">
                        <AssetThumbnail
                          url={generatedImages[role]}
                          label={ROLE_LABELS[role] ?? role}
                          onOpen={setPreviewImage}
                        />
                        <span className="tt-ai-gallery-label">{ROLE_LABELS[role] ?? role}</span>
                      </div>
                    ))}
                  </div>
                )}

                {hasTabs && (
                  <div className="tt-ai-gallery-tabs" aria-label="탭 아이콘">
                    <h4>탭 아이콘</h4>
                    <div className="tt-ai-gallery-tab-scroll" role="region" aria-label="탭 아이콘 미리보기" tabIndex={0}>
                      <div className="tt-ai-gallery-tab-rows">
                        <div className="tt-ai-gallery-tab-row" aria-label="일반 아이콘">
                          <span className="tt-ai-gallery-row-label">일반</span>
                          {renderPairRow(TAB_NAMES.map((name) => `tab_icon_${name}`), false)}
                        </div>
                        <div className="tt-ai-gallery-tab-row" aria-label="선택 아이콘">
                          <span className="tt-ai-gallery-row-label">선택</span>
                          {renderPairRow(TAB_NAMES.map((name) => `tab_icon_${name}`), true)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {hasIndicators && (
                  <div className="tt-ai-gallery-tabs" aria-label="잠금 표시">
                    <h4>잠금 표시</h4>
                    <div className="tt-ai-gallery-tab-scroll" role="region" aria-label="잠금 표시 미리보기" tabIndex={0}>
                      <div className="tt-ai-gallery-tab-rows">
                        <div className="tt-ai-gallery-tab-row tt-ai-gallery-indicator-row" aria-label="일반 잠금 표시">
                          <span className="tt-ai-gallery-row-label">일반</span>
                          {renderPairRow(INDICATOR_NUMBERS.map((num) => `passcode_indicator_${num}`), false)}
                        </div>
                        <div className="tt-ai-gallery-tab-row tt-ai-gallery-indicator-row" aria-label="선택 잠금 표시">
                          <span className="tt-ai-gallery-row-label">선택</span>
                          {renderPairRow(INDICATOR_NUMBERS.map((num) => `passcode_indicator_${num}`), true)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {visibleTrailing.length > 0 && (
                  <div className="tt-ai-gallery-trailing mt-2" role="region" aria-label="배경과 기타 이미지" tabIndex={0}>
                    {visibleTrailing.map((role) => (
                      <div key={role} className="tt-ai-gallery-card">
                        <AssetThumbnail
                          url={generatedImages[role]}
                          label={ROLE_LABELS[role] ?? role}
                          onOpen={setPreviewImage}
                        />
                        <span className="tt-ai-gallery-label">{ROLE_LABELS[role] ?? role}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="tt-ai-hint">
                {staged.source === "fixture" ? "테스트 픽스처" : `작업 ${staged.jobId}`} · 에셋 {staged.files.size}개
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleApplyToEditor()}
              disabled={applying || isGenerating}
              className="tt-press inline-flex min-h-9 w-full items-center justify-center rounded-full border border-tt-line-strong bg-tt-ink px-3 py-2 text-xs font-bold text-tt-surface transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:opacity-45"
            >
              {applying ? "적용 중..." : "/edit에 적용"}
            </button>
          </>
        ) : (
          <p className="tt-ai-hint" role="status">
            이미지 생성이 완료되면 바로 보여드릴게요.
          </p>
        )}
      </section>

      {(canUndoAiApply || bubbleFallback || lastSummary) && (
        <section aria-label="적용 결과 및 복구" className="tt-ai-reply mt-3 grid gap-2">
          {lastSummary && (
            <div className="grid gap-1 text-[11px] text-tt-ink-soft">
              <strong className="text-tt-ink">적용 리포트 · {lastSummary.name}</strong>
              <p className="m-0">
                누락 슬롯 {lastSummary.report.missing.length}건 · 플랫폼 충돌 {lastSummary.report.conflicts.length}건 · 리사이즈 필요{" "}
                {lastSummary.report.needsResize.length}건
                {lastSummary.unmapped.length > 0 ? ` · 미매핑 ${lastSummary.unmapped.length}건` : ""}
              </p>
              {lastSummary.report.missing.length > 0 && (
                <p className="m-0 text-tt-ink">
                  누락: {lastSummary.report.missing.slice(0, 3).map((item) => item.slotId).join(", ")}
                  {lastSummary.report.missing.length > 3 ? ` 외 ${lastSummary.report.missing.length - 3}건` : ""}
                </p>
              )}
              {lastSummary.report.conflicts.length > 0 && (
                <p className="m-0 text-tt-ink">
                  충돌({lastSummary.report.conflicts.length}건)은 활성 플랫폼 값 기준으로 반영했습니다.
                </p>
              )}
            </div>
          )}

          {bubbleFallback && (
            <div className="rounded-xl border border-tt-line-strong bg-tt-surface p-2.5 text-[11px] text-tt-ink">
              <p className="m-0 font-semibold">말풍선 합성에 실패해 기본 말풍선을 유지했습니다.</p>
              {bubbleFallback.issues[0] && <p className="mt-0.5 text-tt-ink-soft">{bubbleFallback.issues[0]}</p>}
              <button
                type="button"
                onClick={() => void handleRetryBubbleCompose()}
                disabled={applying}
                className="tt-press mt-2 inline-flex items-center gap-1 rounded-full border border-tt-line-strong bg-tt-surface-quiet px-2.5 py-1 font-semibold text-tt-ink hover:bg-tt-surface disabled:opacity-45"
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>말풍선 다시 합성</span>
              </button>
            </div>
          )}

          {canUndoAiApply && (
            <button
              type="button"
              onClick={() => void handleUndo()}
              disabled={applying}
              className="tt-press inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-full border border-tt-line-strong bg-tt-surface px-3 py-1.5 text-xs font-semibold text-tt-ink hover:bg-tt-surface-quiet disabled:opacity-45"
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>되돌리기</span>
            </button>
          )}
        </section>
      )}

      {previewImage && <AssetPreviewDialog image={previewImage} onClose={() => setPreviewImage(null)} />}
    </div>
  );
}

function AiFollowupPanel({ ai, current, slot, platform, templateId, aiJob, applying, onPreview, onApply, onDirectEdit }: {
  ai: AiProjectState; current: RoleDraft; slot?: { id: string; role: string; kind: string }; platform: ThemePlatform; templateId: ThemeTemplateId; aiJob: UseAiJobReturn; applying: boolean;
  onDirectEdit?: () => void; onPreview: (view: ThemeDraft | null) => void; onApply: NonNullable<AiSidePanelProps["onApplyEngineRevision"]>;
}) {
  const [instruction,setInstruction] = useState("");
  const [removed,setRemoved] = useState<string>();
  const [confirmed,setConfirmed] = useState<EditableKind[]>([]);
  const targetLabels = { character: "캐릭터", partner: "상대", background: "채팅 배경" };
  const phase = aiJob.revisionPhase;
  const resumeRevision = aiJob.resumeRevision;
  const chip = slot && removed !== slot.id ? chipForSlot(slot, { hasPartnerImage: Boolean(aiJob.staged?.manifest.bubbles.partnerPath), integrated: aiJob.staged?.manifest.bubbles.mode === "integrated" }) : undefined;
  useEffect(() => { if (phase.phase === "confirm") setConfirmed(phase.response.suggested); }, [phase]);
  useEffect(() => { if (ai.pendingRevisionId && phase.phase === "idle") resumeRevision(ai.jobId, ai.pendingRevisionId, ai.appliedRevision); }, [ai.pendingRevisionId, ai.jobId, ai.appliedRevision, resumeRevision, phase.phase]);
  return <section aria-label="AI 수정" className="grid gap-3 p-4"><h2>AI 수정</h2>
    {chip && <div>{chip.labelKo} <button type="button" onClick={() => setRemoved(slot?.id)}>칩 빼기</button>{chip.kind !== "editable" && <p>{chip.guideKo}</p>}</div>}
    <form className="tt-ai-followup-form" onSubmit={e => { e.preventDefault(); if (!instruction.trim() || (chip && chip.kind !== "editable")) return; void aiJob.submitRevision({ jobId: ai.jobId, instruction: instruction.trim(), selectedKind: chip?.kind === "editable" ? chip.target : undefined }, { appliedRevision: ai.appliedRevision }); }}>
      <input aria-label="AI 수정 요청" value={instruction} maxLength={500} onChange={e => setInstruction(e.target.value)} placeholder="더 통통하게, 볼터치 넣어줘" />
      <button disabled={applying || ["asking","running","downloading"].includes(phase.phase) || Boolean(chip && chip.kind !== "editable")}>수정 요청</button>
    </form><p>색·크기·말풍선 늘림은 AI 없이 바로 고칠 수 있어요.</p>
    {phase.phase === "confirm" && <div><p>이 이미지들을 바꿀까요?</p>{phase.response.options.map(k => <label key={k} className="block"><input type="checkbox" checked={confirmed.includes(k)} onChange={e => setConfirmed(prev => e.target.checked ? [...prev,k] : prev.filter(x => x !== k))} />{targetLabels[k]} {phase.response.wording[k]}</label>)}<p>그대로 둘 것: {phase.response.preserved.map(k => targetLabels[k]).join(", ")}</p>{phase.response.unsupported.map(k => <p key={k}>{unsupportedTargetGuide(k)}</p>)}<button disabled={!confirmed.length} onClick={() => void aiJob.confirmRevision(confirmed)}>바꾸기</button><button onClick={aiJob.clearRevision}>취소</button></div>}
    {phase.phase === "answered" && <p>{phase.response.status === "unsupported" ? phase.response.unsupported.map(unsupportedTargetGuide).join(" ") : phase.response.status === "nothing" ? "바꿀 대상을 찾지 못했어요. 바꿀 요소를 미리보기에서 눌러 주세요." : "캐릭터를 바꾸는 중이에요. 끝난 뒤 다시 요청해 주세요."}</p>}
    {(phase.phase === "asking" || phase.phase === "running" || phase.phase === "downloading") && <p role="status">{phase.phase === "running" ? phase.revision.targets.map(k => targetLabels[k]).join(", ") + " 다시 그리는 중" : "수정 결과 준비 중"}</p>}
    {phase.phase === "failed" && <p role="alert">{phase.message}<button onClick={() => void aiJob.retryRevision()}>다시 시도</button>{onDirectEdit && <button onClick={onDirectEdit}>직접 편집</button>}<a href="/template">템플릿 둘러보기</a></p>}
    {phase.phase === "staged" && <AiRevisionCompare staged={phase.staged} current={current} ai={ai} platform={platform} templateId={templateId} applying={applying} onPreview={onPreview} onDismiss={aiJob.clearRevision} onApply={async roles => { const result = await onApply(phase.staged, { overwriteRoles: roles }); if (result.ok) { aiJob.clearRevision(); aiJob.setNotice("적용했어요."); } else aiJob.setError("수정 결과를 적용하지 못했어요."); }} />}
  </section>;
}
