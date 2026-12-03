"use client";

import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { AlertTriangle, Check, ImagePlus, Loader2, RotateCcw, Sparkles, X } from "lucide-react";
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

type StagedResult = {
  source: "engine" | "fixture";
  jobId: string;
  title: string;
  manifest: EngineResultManifest;
  files: Map<string, Blob>;
};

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
  const [concept, setConcept] = useState("");
  const [quality, setQuality] = useState<number>(2);
  const [bubbleStructure, setBubbleStructure] = useState<AiBubbleStructureOption>("auto");
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  const [config, setConfig] = useState<AiEngineConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [pollingJobId, setPollingJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<EngineJobStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [staged, setStaged] = useState<StagedResult | null>(null);

  const pollTimerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const lastInputRef = useRef<{ concept: string; quality: number; bubbleStructure: AiBubbleStructureOption; files: File[] } | null>(null);

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [files]);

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

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!concept.trim() || submitting || pollingJobId || downloading) return;
    void runSubmit({ concept: concept.trim(), quality, bubbleStructure, files });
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
        title: "테스트 픽스처 테마",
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

  const isGenerating = submitting || pollingJobId !== null || downloading;
  const progress = jobStatus ? summarizeJobProgress(jobStatus) : null;
  const activePhaseIndex = progress ? AI_PIPELINE_PHASES.findIndex((p) => p.id === progress.phase) : 0;

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-4 text-tt-ink">
      <header className="flex items-start justify-between gap-2 border-b border-tt-line pb-2.5">
        <div>
          <h3 className="text-sm font-bold tracking-[-0.01em] text-tt-ink">AI 테마 생성</h3>
          <p className="mt-0.5 text-[11px] text-tt-ink-soft">
            {config?.engineConfigured
              ? `엔진 연결됨${config.engineHost ? ` · ${config.engineHost}` : ""}`
              : "로컬 시험 모드 · 엔진 미연결"}
          </p>
        </div>
        <Sparkles size={15} className="mt-0.5 shrink-0 text-tt-ink-soft" aria-hidden="true" />
      </header>

      {config && !config.engineConfigured && (
        <div className="rounded-xl border border-tt-line bg-tt-surface-faint p-3 text-xs text-tt-ink-soft">
          <p className="font-semibold text-tt-ink">엔진 서버가 연결되지 않았습니다</p>
          <p className="mt-1 leading-relaxed">
            <code>TALKTHEME_ENGINE_URL</code>이 비어 있어 생성 요청 대신 내장 테스트 픽스처로 <code>/edit</code> 적용·되돌리기 흐름을 바로 시험할 수 있습니다.
          </p>
          {configError && <p className="mt-1 text-[11px] text-tt-ink-soft">{configError}</p>}
          <button
            type="button"
            onClick={handleLoadFixture}
            disabled={applying || isGenerating}
            className="tt-press mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-tt-line-strong bg-tt-surface px-2.5 py-1.5 text-xs font-semibold text-tt-ink hover:bg-tt-surface-quiet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:opacity-50"
          >
            테스트 픽스처 불러오기
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid gap-3">
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor={conceptId} className="text-xs font-semibold text-tt-ink">
              테마 컨셉
            </label>
            <span className="text-[11px] text-tt-ink-soft">{concept.length} / 500</span>
          </div>
          <textarea
            id={conceptId}
            value={concept}
            onChange={(event) => setConcept(event.target.value)}
            rows={3}
            maxLength={500}
            placeholder="예: 비 오는 날 창가에서 졸고 있는 치즈 고양이, 포근한 파스텔 톤"
            className="w-full resize-y rounded-xl border border-tt-line bg-tt-surface px-3 py-2 text-xs text-tt-ink placeholder:text-tt-ink-soft/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-semibold text-tt-ink">참조 사진 (선택)</span>
            <span className="text-[11px] text-tt-ink-soft">최대 {MAX_REFERENCES}장</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {previews.map((src, index) => (
              <figure key={src} className="relative size-14 overflow-hidden rounded-lg border border-tt-line bg-tt-surface-faint">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={files[index]?.name ?? "참조 사진"} className="size-full object-cover" />
                <button
                  type="button"
                  aria-label={`${files[index]?.name ?? "이미지"} 삭제`}
                  onClick={() => setFiles((prev) => prev.filter((_, itemIndex) => itemIndex !== index))}
                  className="absolute right-0.5 top-0.5 grid size-5 place-items-center rounded-full bg-tt-surface/90 text-tt-ink shadow-sm hover:bg-tt-surface"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </figure>
            ))}
            {files.length < MAX_REFERENCES && (
              <label className="tt-press flex size-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-tt-line-strong bg-tt-surface-faint text-[11px] text-tt-ink-soft hover:bg-tt-surface-quiet">
                <ImagePlus size={15} aria-hidden="true" />
                <span>추가</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  onChange={handlePickFiles}
                  className="sr-only"
                />
              </label>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <fieldset className="grid gap-1">
            <legend className="mb-1 text-xs font-semibold text-tt-ink">품질</legend>
            <select
              aria-label="품질"
              value={quality}
              onChange={(event) => setQuality(Number(event.target.value))}
              className="rounded-lg border border-tt-line bg-tt-surface px-2.5 py-1.5 text-xs text-tt-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
            >
              {QUALITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </fieldset>

          <fieldset className="grid gap-1">
            <legend className="mb-1 text-xs font-semibold text-tt-ink">말풍선 구조</legend>
            <select
              aria-label="말풍선 구조"
              value={bubbleStructure}
              onChange={(event) => setBubbleStructure(event.target.value as AiBubbleStructureOption)}
              className="rounded-lg border border-tt-line bg-tt-surface px-2.5 py-1.5 text-xs text-tt-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
            >
              {BUBBLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </fieldset>
        </div>

        <button
          type="submit"
          disabled={!concept.trim() || isGenerating || applying}
          className="tt-press inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-tt-line-strong bg-tt-ink px-3 py-2 text-xs font-bold text-tt-surface transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:cursor-not-allowed disabled:opacity-45"
        >
          {isGenerating ? (
            <>
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              <span>{downloading ? "결과 다운로드 중" : "생성 진행 중"}</span>
            </>
          ) : (
            <span>생성 요청</span>
          )}
        </button>
      </form>

      {(isGenerating || jobStatus) && (
        <section aria-label="생성 진행 상태" className="rounded-xl border border-tt-line bg-tt-surface-faint p-3">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-xs font-bold text-tt-ink" aria-live="polite">
              {downloading ? "결과 파일 다운로드 중" : progress?.text ?? "작업 요청 중"}
            </strong>
            {pollingJobId && (
              <button
                type="button"
                onClick={handleCancel}
                className="rounded-md border border-tt-line bg-tt-surface px-2 py-0.5 text-[11px] font-semibold text-tt-ink-soft hover:text-tt-ink"
              >
                취소
              </button>
            )}
          </div>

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
            <ul className="mt-2 grid gap-1 text-[11px] text-tt-ink-soft">
              {jobStatus.steps.map((step, index) => (
                <li key={`${step.name}-${index}`} className="flex items-center justify-between">
                  <span>{mapStepNameToKoreanLabel(step.name)}</span>
                  <span className="font-medium text-tt-ink">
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
            </ul>
          )}
        </section>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-tt-line-strong bg-tt-surface-quiet p-3 text-xs text-tt-ink">
          <div className="flex items-start gap-2">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-tt-ink" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{error}</p>
              {(lastInputRef.current || concept.trim()) && !isGenerating && (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="mt-2 inline-flex items-center gap-1 rounded-lg border border-tt-line-strong bg-tt-surface px-2.5 py-1 text-[11px] font-semibold text-tt-ink hover:bg-tt-surface-faint"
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
        <p role="status" className="rounded-xl border border-tt-line bg-tt-surface-faint px-3 py-2 text-xs text-tt-ink">
          {notice}
        </p>
      )}

      {staged && (
        <section aria-label="준비된 AI 결과" className="rounded-xl border border-tt-line-strong bg-tt-surface p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-tt-ink">{staged.title}</p>
              <p className="mt-0.5 text-[11px] text-tt-ink-soft">
                {staged.source === "fixture" ? "테스트 픽스처" : `작업 ${staged.jobId}`} · 에셋 {staged.files.size}개
              </p>
            </div>
            <Check size={15} className="shrink-0 text-tt-ink" aria-hidden="true" />
          </div>

          <button
            type="button"
            onClick={() => void handleApplyToEditor()}
            disabled={applying || isGenerating}
            className="tt-press mt-3 inline-flex min-h-9 w-full items-center justify-center rounded-xl border border-tt-line-strong bg-tt-ink px-3 py-2 text-xs font-bold text-tt-surface transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:opacity-45"
          >
            {applying ? "적용 중..." : "/edit에 적용"}
          </button>
        </section>
      )}

      {(canUndoAiApply || bubbleFallback || lastSummary) && (
        <section aria-label="적용 결과 및 복구" className="grid gap-2 rounded-xl border border-tt-line bg-tt-surface-faint p-3 text-xs">
          {lastSummary && (
            <div className="grid gap-1 text-[11px] text-tt-ink-soft">
              <p className="font-semibold text-tt-ink">적용 리포트 · {lastSummary.name}</p>
              <p>
                누락 슬롯 {lastSummary.report.missing.length}건 · 플랫폼 충돌 {lastSummary.report.conflicts.length}건 · 리사이즈 필요{" "}
                {lastSummary.report.needsResize.length}건
                {lastSummary.unmapped.length > 0 ? ` · 미매핑 ${lastSummary.unmapped.length}건` : ""}
              </p>
              {lastSummary.report.missing.length > 0 && (
                <p className="text-tt-ink">
                  누락: {lastSummary.report.missing.slice(0, 3).map((item) => item.slotId).join(", ")}
                  {lastSummary.report.missing.length > 3 ? ` 외 ${lastSummary.report.missing.length - 3}건` : ""}
                </p>
              )}
              {lastSummary.report.conflicts.length > 0 && (
                <p className="text-tt-ink">
                  충돌({lastSummary.report.conflicts.length}건)은 활성 플랫폼 값 기준으로 반영했습니다.
                </p>
              )}
            </div>
          )}

          {bubbleFallback && (
            <div className="rounded-lg border border-tt-line-strong bg-tt-surface p-2.5 text-[11px] text-tt-ink">
              <p className="font-semibold">말풍선 합성에 실패해 기본 말풍선을 유지했습니다.</p>
              {bubbleFallback.issues[0] && <p className="mt-0.5 text-tt-ink-soft">{bubbleFallback.issues[0]}</p>}
              <button
                type="button"
                onClick={() => void handleRetryBubbleCompose()}
                disabled={applying}
                className="tt-press mt-2 inline-flex items-center gap-1 rounded-lg border border-tt-line-strong bg-tt-surface-quiet px-2.5 py-1 font-semibold text-tt-ink hover:bg-tt-surface disabled:opacity-45"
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
              className="tt-press inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-tt-line-strong bg-tt-surface px-3 py-1.5 text-xs font-semibold text-tt-ink hover:bg-tt-surface-quiet disabled:opacity-45"
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>되돌리기</span>
            </button>
          )}
        </section>
      )}
    </div>
  );
}
