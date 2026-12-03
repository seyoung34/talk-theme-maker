"use client";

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
import { AlertTriangle, ArrowUp, Check, ChevronDown, Circle, ImagePlus, Loader2, RotateCcw, X } from "lucide-react";
import type {
  ApplyEngineResultOutcome,
  RetryBubbleComposeOutcome,
  UndoAiApplyOutcome,
} from "@/components/project/hooks/useAiResultApply";
import type { BubbleComposeFallback, EngineApplySummary } from "@/lib/theme/engineResult/applyToEditor";
import {
  AI_PIPELINE_PHASES,
  AiEngineClientError,
  createAiJob,
  downloadAiJobResult,
  fetchAiEngineConfig,
  getAiJobStatus,
  loadFixtureEngineResult,
  mapStepNameToKoreanLabel,
  summarizeJobProgress,
  type AiBubbleStructureOption,
  type AiEngineConfig,
  type EngineJobStatus,
} from "@/lib/theme/engineResult/client";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";

const MAX_REFERENCES = 4;
const SCROLLBAR_IDLE_MS = 850;

const QUALITY_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1, label: "1 · 빠름" },
  { value: 2, label: "2 · 표준" },
  { value: 3, label: "3 · 정밀" },
  { value: 4, label: "4 · 최고" },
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

type StagedResult = {
  source: "engine" | "fixture";
  jobId: string;
  title: string;
  manifest: EngineResultManifest;
  files: Map<string, Blob>;
};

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

export type AiSidePanelProps = {
  applying: boolean;
  canUndoAiApply: boolean;
  bubbleFallback: BubbleComposeFallback | null;
  lastSummary: EngineApplySummary | null;
  onApplyEngineResult: (
    rawManifest: unknown,
    files: ReadonlyMap<string, Blob>,
    options?: { name?: string },
  ) => Promise<ApplyEngineResultOutcome>;
  onRetryBubbleCompose: () => Promise<RetryBubbleComposeOutcome>;
  onUndoAiApply: () => Promise<UndoAiApplyOutcome>;
};

export function AiSidePanel({
  applying,
  canUndoAiApply,
  bubbleFallback,
  lastSummary,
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

  const [config, setConfig] = useState<AiEngineConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  const [submittedRequest, setSubmittedRequest] = useState<{ concept: string; createdAt: string } | null>(null);
  const [stepsExpanded, setStepsExpanded] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [pollingJobId, setPollingJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<EngineJobStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [staged, setStaged] = useState<StagedResult | null>(null);
  const [stagedFileUrls, setStagedFileUrls] = useState<Map<string, string>>(new Map());
  const [previewImage, setPreviewImage] = useState<ImagePreview | null>(null);

  const pollTimerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const lastInputRef = useRef<{ concept: string; quality: number; bubbleStructure: AiBubbleStructureOption; files: File[] } | null>(null);
  const onScrollActivity = useScrollbarActivity();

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

  useEffect(() => {
    let active = true;
    fetchAiEngineConfig()
      .then((value) => {
        if (active) {
          setConfig(value);
          setConfigError(null);
        }
      })
      .catch((cause) => {
        if (active) {
          setConfig({ engineConfigured: false, engineHost: null });
          setConfigError(cause instanceof Error ? cause.message : "엔진 설정을 확인하지 못했습니다.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const stopPolling = useCallback(() => {
    cancelledRef.current = true;
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setPollingJobId(null);
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const startPolling = useCallback(
    (jobId: string, title: string) => {
      cancelledRef.current = false;
      setPollingJobId(jobId);
      setError(null);
      setNotice(null);

      let attempt = 0;

      const pollOnce = async () => {
        if (cancelledRef.current) return;
        try {
          const status = await getAiJobStatus(jobId);
          if (cancelledRef.current) return;
          setJobStatus(status);

          if (status.done) {
            setPollingJobId(null);
            if (status.status === "failed") {
              const firstIssue = status.issues[0]?.whatKo;
              setError(firstIssue || "AI 테마 생성이 실패했습니다.");
              return;
            }
            setDownloading(true);
            try {
              const result = await downloadAiJobResult(jobId);
              if (cancelledRef.current) return;
              setStaged({
                source: "engine",
                jobId,
                title,
                manifest: result.manifest,
                files: result.files,
              });
              setNotice("결과를 불러왔습니다. 확인 후 /edit에 적용할 수 있습니다.");
            } catch (downloadCause) {
              if (!cancelledRef.current) {
                setError(downloadCause instanceof Error ? downloadCause.message : "결과를 가져오지 못했습니다.");
              }
            } finally {
              if (!cancelledRef.current) setDownloading(false);
            }
            return;
          }

          attempt += 1;
          const baseDelay = Math.min(5000, 3000 + Math.floor(attempt / 3) * 1000);
          const delay = typeof document !== "undefined" && document.hidden ? baseDelay * 2 : baseDelay;
          pollTimerRef.current = window.setTimeout(() => {
            void pollOnce();
          }, delay);
        } catch (cause) {
          if (cancelledRef.current) return;
          setPollingJobId(null);
          setError(cause instanceof Error ? cause.message : "작업 상태를 조회하지 못했습니다.");
        }
      };

      void pollOnce();
    },
    [],
  );

  const runSubmit = useCallback(
    async (payload: { concept: string; quality: number; bubbleStructure: AiBubbleStructureOption; files: File[] }) => {
      stopPolling();
      setSubmitting(true);
      setError(null);
      setNotice(null);
      setJobStatus(null);
      setStaged(null);
      setStepsExpanded(true);
      setSubmittedRequest({ concept: payload.concept, createdAt: new Date().toISOString() });
      lastInputRef.current = payload;

      try {
        const { jobId } = await createAiJob({
          concept: payload.concept,
          quality: payload.quality,
          bubbleStructure: payload.bubbleStructure,
          references: payload.files,
        });
        startPolling(jobId, payload.concept.trim().slice(0, 24) || "AI 테마");
      } catch (cause) {
        if (cause instanceof AiEngineClientError && cause.code === "ENGINE_NOT_CONFIGURED") {
          setConfig({ engineConfigured: false, engineHost: null });
        }
        setError(cause instanceof Error ? cause.message : "AI 테마 생성 요청에 실패했습니다.");
      } finally {
        setSubmitting(false);
      }
    },
    [startPolling, stopPolling],
  );

  const submitConcept = () => {
    if (!concept.trim() || submitting || pollingJobId || downloading) return;
    void runSubmit({ concept: concept.trim(), quality, bubbleStructure, files });
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    submitConcept();
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submitConcept();
    }
  };

  const handlePickFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (picked.length === 0) return;
    setFiles((prev) => [...prev, ...picked].slice(0, MAX_REFERENCES));
  };

  const handleCancel = () => {
    stopPolling();
    setNotice("진행 중인 상태 확인을 취소했습니다.");
  };

  const handleRetry = () => {
    if (lastInputRef.current) {
      void runSubmit(lastInputRef.current);
      return;
    }
    if (concept.trim()) {
      void runSubmit({ concept: concept.trim(), quality, bubbleStructure, files });
    }
  };

  const handleLoadFixture = () => {
    setError(null);
    try {
      const fixtureResult = loadFixtureEngineResult();
      setStaged({
        source: "fixture",
        jobId: fixtureResult.manifest.jobId,
        title: fixtureResult.manifest.plan.titleKo ?? "테스트 픽스처 테마",
        manifest: fixtureResult.manifest,
        files: fixtureResult.files,
      });
      setNotice("로컬 테스트 픽스처를 불러왔습니다. /edit에 적용해 흐름을 확인할 수 있습니다.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "픽스처를 불러오지 못했습니다.");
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

  const isGenerating = submitting || pollingJobId !== null || downloading;
  const progress = jobStatus ? summarizeJobProgress(jobStatus) : null;
  const activePhaseIndex = progress ? AI_PIPELINE_PHASES.findIndex((p) => p.id === progress.phase) : 0;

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
      className="tt-ai-drawer tt-auto-scrollbar min-h-0 flex-1 overflow-y-auto"
      onScroll={onScrollActivity}
    >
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
              {isGenerating ? <Loader2 size={15} /> : "✳"}
            </span>
            <span className="tt-ai-agent-heading-text">
              <strong aria-live="polite">
                {downloading ? "결과 파일 다운로드 중" : progress?.text ?? "작업 요청 중"}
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
              <ol className="mt-2.5 grid grid-cols-4 gap-1 text-center text-[11px]">
                {AI_PIPELINE_PHASES.map((phase, index) => {
                  const isDone = jobStatus?.done && jobStatus.status === "succeeded";
                  const isActive = !isDone && index === activePhaseIndex;
                  const isPassed = isDone || index < activePhaseIndex;
                  return (
                    <li
                      key={phase.id}
                      className={`rounded-lg border px-1.5 py-1 font-semibold ${
                        isActive
                          ? "border-tt-line-strong bg-tt-surface text-tt-ink"
                          : isPassed
                            ? "border-tt-line bg-tt-surface-quiet text-tt-ink"
                            : "border-tt-line bg-tt-surface-faint text-tt-ink-soft"
                      }`}
                    >
                      {phase.label}
                    </li>
                  );
                })}
              </ol>

              {jobStatus && jobStatus.steps.length > 0 && (
                <ol className="tt-ai-agent-steps">
                  {jobStatus.steps.map((step, index) => (
                    <li key={`${step.name}-${index}`} data-status={step.status}>
                      <span className="tt-ai-agent-icon" aria-hidden="true">
                        {step.status === "running" ? (
                          <Loader2 />
                        ) : step.status === "succeeded" ? (
                          <Check />
                        ) : step.status === "failed" ? (
                          <X />
                        ) : (
                          <Circle />
                        )}
                      </span>
                      <span className="tt-ai-agent-label">{mapStepNameToKoreanLabel(step.name)}</span>
                      <span className="tt-ai-agent-status">
                        {step.status === "succeeded"
                          ? "완료"
                          : step.status === "running"
                            ? "진행 중"
                            : step.status === "failed"
                              ? "실패"
                              : "대기"}
                      </span>
                    </li>
                  ))}
                </ol>
              )}

              {pollingJobId && (
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={handleCancel}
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
              <strong>요청을 완료하지 못했어요</strong>
              <p>{error}</p>
              {(lastInputRef.current || concept.trim()) && !isGenerating && (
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

          <select
            aria-label="품질"
            value={quality}
            onChange={(event) => setQuality(Number(event.target.value))}
            className="tt-ai-composer-select"
          >
            {QUALITY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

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
      </form>

      {config && !config.engineConfigured && (
        <div className="tt-ai-reply mt-3">
          <strong>✳ 로컬 테스트 픽스처</strong>
          <p>
            <code>TALKTHEME_ENGINE_URL</code>이 설정되지 않아 내장 테스트 픽스처로 <code>/edit</code> 적용·되돌리기 흐름을 바로 시험할 수 있습니다.
          </p>
          {configError && <p className="text-[11px] text-tt-ink-muted">{configError}</p>}
          <button
            type="button"
            onClick={handleLoadFixture}
            disabled={applying || isGenerating}
            className="tt-press mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-tt-line-strong bg-tt-surface px-3 py-1.5 text-xs font-semibold text-tt-ink hover:bg-tt-surface-quiet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:opacity-50"
          >
            테스트 픽스처 불러오기
          </button>
        </div>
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
                    <h4 className="m-0 text-xs font-semibold text-tt-ink-muted">탭 아이콘</h4>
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
                    <h4 className="m-0 text-xs font-semibold text-tt-ink-muted">잠금 표시</h4>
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
