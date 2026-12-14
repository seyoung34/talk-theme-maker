"use client";
import Link from "next/link";
import { AiBillingPopover } from "./AiBillingPopover";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";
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
import { AlertTriangle, ArrowUp, Check, ChevronDown, Circle, Plus, Loader2, Minus, RotateCcw, X } from "lucide-react";
import type { UseAiJobReturn } from "@/components/project/hooks/useAiJob";
import { useAiConsent } from "@/components/project/hooks/useAiConsent";
import type {
  ApplyEngineResultOutcome,
  RetryBubbleComposeOutcome,
  UndoAiApplyOutcome,
} from "@/components/project/hooks/useAiResultApply";
import type { BubbleComposeFallback, EngineApplySummary } from "@/lib/theme/engineResult/applyToEditor";
import {
  requestAiRevision,
  mapStepNameToKoreanLabel,
  summarizeJobProgress,
} from "@/lib/theme/engineResult/client";
import { MAX_REFERENCES } from "@/lib/theme/engineResult/referenceLimits";

import { chipForSlot, editableKindLabels, unsupportedTargetGuide } from "@/lib/theme/engineResult/editTargets";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { isCanonicalRole, type CanonicalRole } from "@/lib/theme/role/registry";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { ThemePlatform } from "@/lib/theme/types";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { AiRevisionStaged } from "./hooks/useAiJob";
import type { EditableKind } from "@/lib/theme/engineResult/client";
import { AiRevisionCompare } from "./AiRevisionCompare";

const SCROLLBAR_IDLE_MS = 850;

import { aiGalleryImages } from "./aiGalleryImages";
import { AI_GENERATION_QUALITY } from "./aiQuality";



const ROLE_LABELS: Record<string, string> = {
  bubble_me_1: "나의 첫 말풍선",
  bubble_me_2: "나의 이어진 말풍선",
  bubble_you_1: "상대 첫 말풍선",
  bubble_you_2: "상대 이어진 말풍선",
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
  analyticsVisible?: boolean;
  presentation?: "desktop" | "mobile";
  canResetAiRole?: (role: CanonicalRole) => boolean;
  onResetAiRole?: (role: CanonicalRole) => Promise<UndoAiApplyOutcome>;
  onPromptSubmit?: () => void;
  onDirectEdit?: () => void;
  aiProject?: AiProjectState;
  currentRoleDraft?: RoleDraft;
  selectedSlot?: { id: string; role: string; kind: string; section?: string };
  platform?: ThemePlatform;
  templateId?: ThemeTemplateId;
  onPreviewRevision?: (view: ThemeDraft | null) => void;
  onApplyEngineRevision?: (staged: AiRevisionStaged, options: { overwriteRoles: readonly CanonicalRole[] }) => Promise<ApplyEngineResultOutcome>;
  onSelectBackground?: (id: string) => Promise<UndoAiApplyOutcome>;
  initialQuality?: number;
  aiJob: UseAiJobReturn;
  applying: boolean;
  canUndoAiApply: boolean;
  bubbleFallback: BubbleComposeFallback | null;
  lastSummary: EngineApplySummary | null;
  onApplyEngineResult: (
    rawManifest: unknown,
    files: ReadonlyMap<string, Blob>,
    options?: { name?: string; prompt?: string; quality?: number; overwriteRoles?: readonly CanonicalRole[] },
  ) => Promise<ApplyEngineResultOutcome>;
  onRetryBubbleCompose: () => Promise<RetryBubbleComposeOutcome>;
  onUndoAiApply: () => Promise<UndoAiApplyOutcome>;
};

export function AiSidePanel({
  canResetAiRole, onResetAiRole, aiProject, currentRoleDraft, selectedSlot, platform, templateId, onPreviewRevision, onApplyEngineRevision, onSelectBackground,
  presentation = "desktop", analyticsVisible = true, onPromptSubmit, onDirectEdit, initialQuality = AI_GENERATION_QUALITY,
  aiJob,
  applying,
  canUndoAiApply,
  bubbleFallback,
  onApplyEngineResult,
  onRetryBubbleCompose,
  onUndoAiApply,
}: AiSidePanelProps) {
  const conceptId = useId();
  const stepsDetailsId = useId();
  const [concept, setConcept] = useState("");
  const [initialCompareJob, setInitialCompareJob] = useState<string>();
  const [newGeneration, setNewGeneration] = useState(false);
  const [chooseIntent, setChooseIntent] = useState(false);
  const submitting = useRef(false);
  const { ensureConsent, consentDialog } = useAiConsent();
  const [routing, setRouting] = useState(false);
  const [removedChip, setRemovedChip] = useState<string>();
  const chip = selectedSlot && selectedSlot.id !== removedChip ? chipForSlot(selectedSlot, { hasPartnerImage: Boolean(aiJob.staged?.manifest.bubbles.partnerPath), integrated: aiJob.staged?.manifest.bubbles.mode === "integrated" }) : undefined;
  const lastChipEvent = useRef<string | undefined>(undefined);
  const chipTarget = chip ? chip.kind === "direct" ? "direct" : chip.target : undefined;
  const chipSupported = chip?.kind === "editable";
  useEffect(() => {
    if (!analyticsVisible) return;
    if (!aiProject || !chipTarget || !selectedSlot) { lastChipEvent.current = undefined; return; }
    const key = `${selectedSlot.id}:${chipTarget}`;
    if (lastChipEvent.current === key) return;
    lastChipEvent.current = key;
    trackAiInteraction("ai_edit_target_selected", { target: chipTarget, source: "slot_click", supported: chipSupported });
    if (!chipSupported) trackAiInteraction("ai_edit_target_unsupported", { target: chipTarget as import("@/lib/theme/engineResult/client").UnsupportedTarget | "direct" });
  }, [aiProject, chipTarget, chipSupported, selectedSlot, analyticsVisible]);

  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  const [stepsExpanded, setStepsExpanded] = useState(aiJob.isGenerating);
  const [stagedFileUrls, setStagedFileUrls] = useState<Map<string, string>>(new Map());
  const [composedBubbleUrls, setComposedBubbleUrls] = useState<Record<string, string>>({});
  const [previewImage, setPreviewImage] = useState<ImagePreview | null>(null);

  const prevGeneratingRef = useRef(aiJob.isGenerating);
  const onScrollActivity = useScrollbarActivity();

  const {
    config,
    submittedRequest,
    pollingJobId,
    jobStatus,
    downloading,
    isGenerating,
    error,
    staged,
    canRetry,
    submit,
    retry,
    cancel,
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

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    setComposedBubbleUrls({});
    if (staged?.manifest.bubbles.mode === "separated") {
      void import("@/lib/theme/engineResult/compose/dom/composeEngineBubbles").then(async ({ composeEngineBubbles }) => {
        const result = await composeEngineBubbles(staged.manifest, async (path) => staged.files.get(path), { platforms: ["ios"] });
        if (cancelled || !result.ok) return;
        const images: Record<string, string> = {};
        for (const bubble of result.platforms.ios?.bubbles ?? []) {
          const url = URL.createObjectURL(bubble.file);
          urls.push(url);
          images[bubble.role] = url;
        }
        setComposedBubbleUrls(images);
      }).catch(() => { /* Other generated assets remain available if composition fails. */ });
    }
    return () => { cancelled = true; for (const url of urls) URL.revokeObjectURL(url); };
  }, [staged]);

  // Preview-only layer for a running job: never touches the editor draft, autosave or the AI baseline.
  const partial = aiJob.partial;
  const backgroundCandidates = staged?.manifest.backgroundCandidates;
  const backgroundExposure = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!analyticsVisible || !staged || !backgroundCandidates || backgroundExposure.current === staged.jobId) return;
    backgroundExposure.current = staged.jobId;
    trackAnalyticsEvent("ai_background_candidates_viewed", { mode: staged.manifest.plan.mode ?? "light" });
  }, [analyticsVisible, staged, backgroundCandidates]);
  const [partialUrls, setPartialUrls] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!partial) {
      setPartialUrls(new Map());
      return;
    }
    const urls = new Map<string, string>();
    for (const [path, blob] of partial.files.entries()) urls.set(path, URL.createObjectURL(blob));
    setPartialUrls(urls);
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
    };
  }, [partial]);

  const submitConcept = async () => {
    const pendingConcept = concept.trim();
    if (!pendingConcept || isGenerating || applying || submitting.current || ["asking", "running", "downloading", "staged"].includes(aiJob.revisionPhase.phase)) return;
    submitting.current = true;
    onPromptSubmit?.();
    setRouting(true);
    try {
      if (aiProject && !newGeneration) {
        const input = { jobId: aiProject.jobId, instruction: pendingConcept, selectedKind: chip?.kind === "editable" ? chip.target : undefined };
        if (input.selectedKind) {
          setChooseIntent(false);
          await aiJob.submitRevision(input, { appliedRevision: aiProject.appliedRevision });
        } else {
          const { response } = await requestAiRevision(aiProject.jobId, { instruction: pendingConcept, dryRun: true });
          if (response.status === "ready" && !/새로|처음부터|다른 컨셉/.test(pendingConcept)) {
            await aiJob.submitRevision(input, { appliedRevision: aiProject.appliedRevision });
          } else {
            setChooseIntent(true);
          }
        }
        return;
      }
      if (!(await ensureConsent())) return;
      const ok = await submit({
        concept: pendingConcept, quality: AI_GENERATION_QUALITY,
        bubbleStructure: "auto",
        files, mode: "create",
      });
      if (ok) {
        setConcept(current => current.trim() === pendingConcept ? "" : current);
        setNewGeneration(false);
        setChooseIntent(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "요청을 처리하지 못했습니다.");
    } finally {
      submitting.current = false;
      setRouting(false);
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

  const handleApplyToEditor = async (overwriteRoles?: readonly CanonicalRole[]) => {
    if (!staged) return;
    setError(null);
    setNotice(null);
    const outcome = await onApplyEngineResult(staged.manifest, staged.files, { overwriteRoles, name: staged.title, prompt: submittedRequest?.concept, quality: aiJob.submittedRequest?.quality ?? initialQuality });
    if (!outcome.ok && outcome.reason === "autosave") {
      // 화면에는 이미 적용됐다. 적용됨 상태는 유지하고 저장 실패만 알린다.
      setInitialCompareJob(undefined);
      markApplied();
      setError(`적용했지만 저장하지 못했어요. ${outcome.issues?.[0] ?? "잠시 후 다시 저장해 주세요."}`);
      return true;
    }
    if (!outcome.ok) {
      if (outcome.reason === "comparison") { setInitialCompareJob(staged.jobId); return; }
      const detail = outcome.issues?.[0];
      setError(detail ? `적용하지 못했습니다: ${detail}` : `적용하지 못했습니다 (${outcome.reason}).`);
      return;
    }
    if (staged.source === "engine") trackAiResultAppliedOnce(staged.jobId, { platform: platform ?? "unknown", applied_revision: staged.manifest.revision, has_bubble_fallback: Boolean(outcome.summary.bubbleFallback) });
    setInitialCompareJob(undefined);
    markApplied();
    setNotice(
      outcome.summary.bubbleFallback
        ? "테마를 적용했습니다. 말풍선 합성은 실패해 기본 말풍선을 유지했습니다."
        : `테마("${outcome.summary.name}")를 /edit에 적용했습니다.`,
    );
    return true;
  };

  const handleUndo = async () => {
    setError(null);
    const outcome = await onUndoAiApply();
    if (!outcome.ok) {
      setError(outcome.issues?.[0] ?? "이전 상태로 되돌리지 못했습니다.");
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
    return { ...composedBubbleUrls, ...aiGalleryImages(staged?.manifest, stagedFileUrls, platform ?? "ios") };
  }, [staged, stagedFileUrls, platform, composedBubbleUrls]);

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
      className={`tt-ai-drawer tt-auto-scrollbar min-h-0 flex flex-col flex-1 overflow-y-auto [&>*]:shrink-0 ${presentation === "mobile" ? "tt-ai-drawer-mobile" : ""}`}
      onScroll={onScrollActivity}
    >
      {consentDialog}
      {presentation === "mobile" && isGenerating ? <div role="status" className="sticky top-0 z-20 rounded-xl border border-tt-line bg-tt-surface px-3 py-2 text-xs font-bold text-tt-ink">{downloading ? "결과 파일 다운로드 중" : progressSummary?.text ?? "작업 요청 중"}</div> : null}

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

      {!staged && partial?.plan && (
        <section className="tt-ai-reply" aria-label="테마 기획 요약" aria-live="polite">
          <strong>✳ {partial.plan.titleKo ?? "테마를 이렇게 준비할게요"}</strong>
          {partial.plan.summaryKo && <p>{partial.plan.summaryKo}</p>}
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

          {isGenerating && <p className="mt-2 text-xs text-tt-ink-soft">생성 되는 동안 자유롭게 편집 가능해요</p>}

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

              {(pollingJobId || downloading) && (
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={cancel}
                    className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-tt-ink-soft hover:text-tt-ink"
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
              {aiJob.generationFailure?.status === 402 && <Link href="/credits" target="_blank" rel="noopener noreferrer">크레딧 충전하기</Link>}
              {aiJob.generationFailure && !isGenerating && <div>
                <p>{aiJob.generationFailure.kind === "safety" ? "이 컨셉으로는 만들 수 없었어요. 다른 분위기의 템플릿으로 바로 시작할 수도 있어요." : aiJob.generationFailure.kind === "paused" ? "잠시 쉬고 있어요. 조금 뒤에 같은 내용으로 다시 시도하거나, 그동안 템플릿으로 시작할 수도 있어요." : "비슷한 분위기의 템플릿으로 바로 시작할 수도 있어요."}</p>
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

      {chip && aiProject && !newGeneration && <p className="text-xs">{chip.labelKo} <button type="button" onClick={() => setRemovedChip(selectedSlot?.id)}>칩 빼기</button>{chip.kind !== "editable" && <span>{chip.guideKo}</span>}</p>}
      {chooseIntent && !newGeneration && <div role="group" aria-label="요청 방식 선택" className="grid gap-2">
        <button type="button" disabled={routing} onClick={() => { setChooseIntent(false); if (aiProject) void aiJob.submitRevision({ jobId: aiProject.jobId, instruction: concept.trim() }, { appliedRevision: aiProject.appliedRevision }); }}>수정할 요소 고르기 / 부분 수정</button>
        <button type="button" onClick={() => { setNewGeneration(true); document.getElementById(conceptId)?.focus(); }}>새 테마로 만들기</button>
      </div>}
      {newGeneration && <p role="status">새 테마 옵션을 고른 뒤 요청해 주세요.</p>}
      {aiProject && currentRoleDraft && platform && templateId && onPreviewRevision && onApplyEngineRevision && <AiFollowupPanel analyticsVisible={analyticsVisible} ai={aiProject} current={currentRoleDraft} platform={platform} templateId={templateId} aiJob={aiJob} applying={applying} onPreview={onPreviewRevision} onApply={onApplyEngineRevision} onDirectEdit={onDirectEdit} />}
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
                  className="absolute right-0.5 top-0.5 z-10 grid size-5 after:absolute after:left-1/2 after:top-1/2 after:-translate-x-1/2 after:-translate-y-1/2 after:size-11 after:content-[''] tt-ai-reference-remove place-items-center rounded-full bg-[#ef4444] text-white shadow-sm ring-2 ring-white transition hover:bg-[#dc2626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ef4444]"
                >
                  <X size={10} aria-hidden="true" />
                </button>
              </figure>
            ))}
          </div>
        )}

        <div className="tt-ai-composer-bar">
          <label className="tt-ai-composer-attach tt-press" title="참고 사진 첨부">
            <Plus size={16} aria-hidden="true" />
            <input type="file" aria-label="참고 사진 첨부" accept="image/png,image/jpeg,image/webp" multiple
              disabled={files.length >= MAX_REFERENCES} onChange={handlePickFiles} className="sr-only" />
          </label>
          <textarea
            id={conceptId}
            aria-label="테마 컨셉"
            value={concept}
            ref={(element) => { if (element && !concept) element.style.height = "auto"; }}
            onChange={(event) => {
              setConcept(event.target.value);
              event.target.style.height = "auto";
              event.target.style.height = `${Math.min(event.target.scrollHeight, 180)}px`;
            }}
            onKeyDown={handleTextareaKeyDown}
            rows={1}
            maxLength={500}
            placeholder="어떤 테마를 만들까요?"
          />
          <AiBillingPopover billing={config?.billing} revision={Boolean(aiProject && !newGeneration)} />
          <button
            type="submit"
            aria-label="생성 요청"
            title="생성 요청"
            aria-busy={isGenerating}
            disabled={!concept.trim() || isGenerating || applying || routing || ["asking", "running", "downloading", "staged"].includes(aiJob.revisionPhase.phase)}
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


      <hr className="tt-ai-divider" />

      <section className="tt-ai-gallery" aria-label="나만의 테마 에셋">
        <h3 className="tt-ai-gallery-heading">나만의 테마 에셋</h3>

        {partial?.aiBackground === "pending" && <p role="status">AI 배경 만드는 중</p>}
        {partial?.aiBackground === "failed" && <p role="status">AI 배경을 만들지 못했어요</p>}
        {backgroundCandidates && <div className="grid grid-cols-2 gap-2" aria-label="채팅 배경 후보">
          {backgroundCandidates.map(candidate => candidate.status === "failed" ? (candidate.source === "ai" ? <p key={candidate.id} role="status">AI 배경을 만들지 못했어요</p> : null) : (
            <button key={candidate.id} type="button" className="rounded-xl border border-tt-line-strong p-2 text-left" aria-pressed={(aiProject?.applied?.background ?? staged?.manifest.plan.backgroundDefault) === candidate.id} disabled={applying || !onSelectBackground || aiProject?.jobId !== staged?.jobId || !candidate.assetPath || !stagedFileUrls.has(candidate.assetPath)} onClick={async () => {
              const result = await onSelectBackground?.(candidate.id);
              if (result?.ok || (result && "applied" in result && result.applied)) {
                trackAnalyticsEvent("ai_background_selected", { source: candidate.source, mode: staged?.manifest.plan.mode ?? "light" });
                if (!result.ok) setError(result.issues?.[0] ?? "배경을 저장하지 못했어요.");
              } else setError("배경을 적용하지 못했어요.");
            }}>
              {candidate.assetPath && stagedFileUrls.get(candidate.assetPath) && <span className="tt-ai-gallery-thumb">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={stagedFileUrls.get(candidate.assetPath)} alt="" />
              </span>}
              <span>{candidate.source === "code" ? "코드 배경" : "AI 배경"}</span>
            </button>
          ))}
        </div>}
        {backgroundCandidates && aiProject?.jobId !== staged?.jobId && <p className="tt-ai-hint">테마를 적용한 뒤 배경을 선택할 수 있어요.</p>}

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


          </>
        ) : partial && partial.files.size > 0 ? (
          <div className="min-w-0">
            <p className="tt-ai-hint" role="status">완성된 이미지부터 먼저 보여드려요. 최종 결과는 생성이 끝나면 확인할 수 있어요.</p>
            <div className="tt-ai-gallery-grid" role="region" aria-label="생성 중 미리보기" tabIndex={0}>
              {partial.ready.filter((item, index, list) => list.findIndex((other) => other.sha256 === item.sha256) === index && partialUrls.has(item.assetPath)).map((item) => {
                const label = (item.role && ROLE_LABELS[item.role]) || (item.group === "background" ? "배경" : item.group === "character" ? "캐릭터" : item.group === "partner" ? "상대 캐릭터" : item.role ?? "키트");
                return (
                  <div key={item.sha256} className="tt-ai-gallery-card">
                    <AssetThumbnail url={partialUrls.get(item.assetPath)} label={label} onOpen={setPreviewImage} />
                    <span className="tt-ai-gallery-label">{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="tt-ai-hint" role="status">
            이미지 생성이 완료되면 바로 보여드릴게요.
          </p>
        )}
      </section>

      {(canUndoAiApply || bubbleFallback) && (
        <section aria-label="적용 결과 및 복구" className="tt-ai-reply mt-3 grid gap-2">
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

      {staged && initialCompareJob === staged.jobId && currentRoleDraft && platform && templateId && onPreviewRevision && <AiRevisionCompare analyticsVisible={analyticsVisible} staged={staged} current={currentRoleDraft} ai={aiProject} platform={platform} templateId={templateId} applying={applying} onPreview={onPreviewRevision} onApply={async roles => !!(await handleApplyToEditor(roles))} onDismiss={() => setInitialCompareJob(undefined)} />}
      {selectedSlot && isCanonicalRole(selectedSlot.role) && canResetAiRole?.(selectedSlot.role) && onResetAiRole && <button type="button" disabled={applying} onClick={async () => {
        if (!isCanonicalRole(selectedSlot.role)) return;
        const result = await onResetAiRole(selectedSlot.role);
        if (result.ok) { trackAiInteraction("ai_role_reset_to_default", { section: selectedSlot.section ?? "ai", slot_role: selectedSlot.role }); setNotice("AI 기본값으로 되돌렸어요."); }
        else setError(result.issues?.[0] ?? "AI 기본값으로 되돌리지 못했습니다.");
      }}>AI 기본값으로 되돌리기</button>}
      <footer className="sticky bottom-0 z-10 mt-auto bg-tt-surface py-3">
            <button
              type="button"
              onClick={() => void handleApplyToEditor()}
              disabled={!staged || applying || isGenerating}
              className="tt-press inline-flex min-h-9 w-full items-center justify-center rounded-full border border-tt-line-strong bg-tt-ink px-3 py-2 text-xs font-bold text-tt-surface transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:opacity-45"
            >
              {applying ? "적용 중..." : "테마에 적용하기"}
            </button>
{isGenerating && <p role="status" className="mt-2 text-center text-xs text-tt-ink-muted">생성이 끝나면 적용할 수 있어요</p>}
</footer>
      {previewImage && <AssetPreviewDialog image={previewImage} onClose={() => setPreviewImage(null)} />}
    </div>
  );
}

function AiFollowupPanel({ analyticsVisible, ai, current, platform, templateId, aiJob, applying, onPreview, onApply, onDirectEdit }: {
  analyticsVisible: boolean; ai: AiProjectState; current: RoleDraft; platform: ThemePlatform; templateId: ThemeTemplateId; aiJob: UseAiJobReturn; applying: boolean;
  onDirectEdit?: () => void; onPreview: (view: ThemeDraft | null) => void; onApply: NonNullable<AiSidePanelProps["onApplyEngineRevision"]>;
}) {
  const [confirmed,setConfirmed] = useState<EditableKind[]>([]);
  const targetLabels = editableKindLabels;
  const phase = aiJob.revisionPhase;
  const lastUnsupported = useRef<string>("");
  useEffect(() => {
    if (!analyticsVisible) return;
    const targets = phase.phase === "confirm" ? phase.response.unsupported : phase.phase === "answered" && phase.response.status === "unsupported" ? phase.response.unsupported : [];
    const key = targets.join(",");
    if (lastUnsupported.current !== key) { lastUnsupported.current = key; for (const target of targets) trackAiInteraction("ai_edit_target_unsupported", { target }); }
  }, [phase, analyticsVisible]);
  const resumeRevision = aiJob.resumeRevision;
  useEffect(() => { if (phase.phase === "confirm") setConfirmed(phase.response.suggested); }, [phase]);
  useEffect(() => { if (ai.pendingRevisionId && phase.phase === "idle") resumeRevision(ai.jobId, ai.pendingRevisionId, ai.appliedRevision); }, [ai.pendingRevisionId, ai.jobId, ai.appliedRevision, resumeRevision, phase.phase]);
  return <section aria-label="AI 수정" className="grid gap-3">
    {phase.phase === "confirm" && <div><p>이 이미지들을 바꿀까요?</p>{phase.response.options.map(k => <label key={k} className="block"><input type="checkbox" checked={confirmed.includes(k)} onChange={e => { if (e.target.checked) trackAiInteraction("ai_edit_target_selected", { target: k, source: "chip", supported: true }); setConfirmed(prev => e.target.checked ? [...prev,k] : prev.filter(x => x !== k)); }} />{targetLabels[k]} {phase.response.wording[k]}</label>)}<p>그대로 둘 것: {phase.response.preserved.map(k => targetLabels[k]).join(", ")}</p>{phase.response.unsupported.map(k => <p key={k}>{unsupportedTargetGuide(k)}</p>)}<button disabled={!confirmed.length} onClick={() => void aiJob.confirmRevision(confirmed)}>바꾸기</button><button onClick={aiJob.clearRevision}>취소</button></div>}
    {phase.phase === "answered" && <p>{phase.response.status === "unsupported" ? phase.response.unsupported.map(unsupportedTargetGuide).join(" ") : phase.response.status === "nothing" ? "바꿀 대상을 찾지 못했어요. 바꿀 요소를 미리보기에서 눌러 주세요." : "이미지를 바꾸는 중이에요. 끝난 뒤 다시 요청해 주세요."}</p>}
    {(phase.phase === "asking" || phase.phase === "running" || phase.phase === "downloading") && <p role="status">{phase.phase === "running" ? phase.revision.targets.map(k => targetLabels[k]).join(", ") + " 다시 그리는 중" : "수정 결과 준비 중"}</p>}
    {phase.phase === "failed" && <p role="alert">{phase.message}{phase.status === 402 && <Link href="/credits" target="_blank" rel="noopener noreferrer">크레딧 충전하기</Link>}<button onClick={() => void aiJob.retryRevision()}>다시 시도</button>{onDirectEdit && <button onClick={onDirectEdit}>직접 편집</button>}<a href="/template">템플릿 둘러보기</a></p>}
    {phase.phase === "staged" && <AiRevisionCompare analyticsVisible={analyticsVisible} staged={phase.staged} current={current} ai={ai} platform={platform} templateId={templateId} applying={applying} onPreview={onPreview} onDismiss={aiJob.clearRevision} onApply={async roles => { const result = await onApply(phase.staged, { overwriteRoles: roles }); if (result.ok) { aiJob.clearRevision(); aiJob.setNotice("적용했어요."); return true; } else if (result.reason === "autosave") { aiJob.clearRevision(); aiJob.setError(`적용했지만 저장하지 못했어요. ${result.issues?.[0] ?? "잠시 후 다시 저장해 주세요."}`); } else aiJob.setError(result.issues?.[0] ?? "수정 결과를 적용하지 못했어요."); return result.reason === "autosave"; }} />}
  </section>;
}
