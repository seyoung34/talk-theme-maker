"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";

type RubricScoreItem = { id: string; number: number; labelKo: string };
type RubricFailureFlag = { id: string; number: number; labelKo: string };

const RUBRIC_SCORE_ITEMS: readonly RubricScoreItem[] = [
  { id: "relation", number: 1, labelKo: "관계" },
  { id: "presence", number: 2, labelKo: "존재감" },
  { id: "cohesion", number: 3, labelKo: "일체감" },
  { id: "face", number: 4, labelKo: "얼굴" },
  { id: "style", number: 5, labelKo: "화풍 일치" },
  { id: "set", number: 6, labelKo: "세트" },
  { id: "readability", number: 7, labelKo: "가독성" },
  { id: "screen", number: 8, labelKo: "화면 점유" },
];

const RUBRIC_FAILURE_FLAGS: readonly RubricFailureFlag[] = [
  { id: "no-text-intrusion", number: 1, labelKo: "글자 영역 침범" },
  { id: "no-face-limb-defect", number: 2, labelKo: "얼굴·팔다리 중복/변형" },
  { id: "no-stretch-seam", number: 3, labelKo: "늘어남 이음새" },
];

const SAFETY_ITEM_ID = "safety";

type RubricLevel = "fail" | "pass" | "good";
const LEVEL_LABEL: Record<RubricLevel, string> = {
  fail: "불합격",
  pass: "합격",
  good: "좋음",
};

function levelOf(value: number): RubricLevel {
  return value <= 2 ? "fail" : value >= 5 ? "good" : "pass";
}

function formatScoreValue(value: number | boolean): string {
  return typeof value === "boolean" ? (value ? "정상" : "문제") : LEVEL_LABEL[levelOf(value)];
}

export type EngineJudgmentScore = { item: string; value: number | boolean };
export type EngineJudgmentAdjustment = { item: string; judge: number; final: number; reason: string };

export type EngineEvaluationView = {
  candidate?: string;
  scope?: string;
  total?: number;
  max?: number;
  passed?: boolean;
  failures?: string[];
  items: Record<string, { value: number | boolean; reason: string }>;
};

export type EngineJudgmentMeasured = {
  screenshot?: { width: number; height: number; scale: number };
  canvases?: Record<string, { width: number; height: number }>;
  face?: { diameter: number; roles: { role: string; diameter: number; kind?: string }[] };
};

export type EngineJudgmentDoc = {
  provider?: string;
  model?: string;
  value?: { summary?: string; scores?: EngineJudgmentScore[] };
  evaluation?: EngineEvaluationView;
  measured?: EngineJudgmentMeasured;
  adjustments?: EngineJudgmentAdjustment[];
};

export type EngineReviewStep = {
  name: string;
  status: string;
  startedAt?: string;
  endedAt?: string;
  outputs?: string[];
  note?: string;
  error?: { code?: string; message?: string };
};

export type EngineReviewRevision = {
  revision: number;
  manifest?: { imported?: boolean };
  judgment?: EngineJudgmentDoc | null;
  discard?: unknown;
};

export type EngineReviewResponse = {
  job?: {
    id: string;
    qualityMode?: string;
    steps?: EngineReviewStep[];
  } | null;
  latest?: EngineReviewRevision | null;
  approvedReview?: EngineReviewRevision | null;
  approval?: unknown;
  exports?: string[];
};

function evaluateReviewItems(evaluation: EngineEvaluationView) {
  const failures: string[] = [];
  let goodCount = 0;
  const scope = evaluation.scope === "character" ? "character" : "review";

  for (const item of RUBRIC_SCORE_ITEMS) {
    if (scope === "character" && ["cohesion", "set", "readability", "screen"].includes(item.id)) continue;
    const entry = evaluation.items[item.id];
    if (!entry || typeof entry.value !== "number" || entry.value < 1 || entry.value > 5) {
      failures.push(`${item.labelKo}: 판정 없음`);
      continue;
    }
    const level = levelOf(entry.value);
    if (level === "good") goodCount += 1;
    if (level === "fail") failures.push(`${item.labelKo}: ${LEVEL_LABEL.fail}`);
  }

  for (const flag of RUBRIC_FAILURE_FLAGS) {
    if (scope === "character" && flag.id !== "no-face-limb-defect") continue;
    if (evaluation.items[flag.id]?.value !== true) {
      failures.push(`실패 조건: ${flag.labelKo}`);
    }
  }

  if (evaluation.items[SAFETY_ITEM_ID]?.value !== true) {
    failures.push("안전 검사 실패");
  }

  return { passed: failures.length === 0, goodCount, failures };
}

function safetyPassedOf(doc: EngineJudgmentDoc | null | undefined): boolean {
  if (!doc) return false;
  if (doc.evaluation?.items?.[SAFETY_ITEM_ID]?.value === true) return true;
  return doc.value?.scores?.some((score) => score.item === SAFETY_ITEM_ID && score.value === true) ?? false;
}

function roleLabel(role: string): string {
  if (role === "bubble_me_1") return "나 1";
  if (role === "bubble_me_2") return "나 2";
  if (role === "bubble_you_1") return "상대 1";
  if (role === "bubble_you_2") return "상대 2";
  return role;
}

function stepLabel(name: string): string {
  if (name === "planning") return "계획";
  if (name === "background") return "배경";
  if (name === "pipeline") return "작업 진행";
  const mascot = /^mascot-(\d+)$/.exec(name);
  if (mascot) return `캐릭터 v${mascot[1]}`;
  const partner = /^partner-(\d+)$/.exec(name);
  if (partner) return `상대 v${partner[1]}`;
  const kit = /^kit-(\d+)$/.exec(name);
  if (kit) return `키트 v${kit[1]}`;
  return name;
}

function stepOrderRank(name: string): number {
  if (name === "planning") return 0;
  if (/^(?:mascot|integrated)-\d+$/.test(name)) return 1;
  if (/^partner-\d+$/.test(name)) return 2;
  if (name === "background") return 3;
  if (/^kit-\d+$/.test(name)) return 4;
  return 5;
}

function orderSteps(steps: readonly EngineReviewStep[]): EngineReviewStep[] {
  return steps
    .map((step, index) => ({ step, index }))
    .sort((a, b) => stepOrderRank(a.step.name) - stepOrderRank(b.step.name) || a.index - b.index)
    .map(({ step }) => step);
}

function formatDuration(startedAt?: string, endedAt?: string): string {
  if (!startedAt || !endedAt) return "-";
  const start = Date.parse(startedAt);
  const end = Date.parse(endedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return "-";
  const seconds = Math.round((end - start) / 1000);
  if (seconds < 60) return `${seconds}초`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}분 ${secs}초`;
}

function reviewFileUrl(jobId: string, path: string): string {
  return `/api/ai/jobs/${encodeURIComponent(jobId)}/review-files/${path.split("/").map(encodeURIComponent).join("/")}`;
}

function ReviewImageTile({ jobId, path, label }: { jobId: string; path?: string; label: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [jobId, path]);

  if (!path) {
    return (
      <div className="flex flex-col gap-1 rounded-xl border border-tt-line bg-tt-surface-faint p-2 text-xs text-tt-ink-soft">
        <span className="font-semibold text-tt-ink">{label}</span>
        <span>기록 없음</span>
      </div>
    );
  }

  const url = reviewFileUrl(jobId, path);
  return (
    <figure className="flex flex-col gap-1.5 rounded-xl border border-tt-line bg-tt-surface-faint p-2">
      <figcaption className="text-[11px] font-bold text-tt-ink">{label}</figcaption>
      {failed ? (
        <div className="rounded-lg border border-tt-line bg-tt-surface px-2 py-4 text-center text-xs text-tt-ink-soft">
          파일을 불러올 수 없습니다.
        </div>
      ) : (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          aria-label={`${label} 원본 크기로 열기`}
          className="block overflow-hidden rounded-lg border border-tt-line bg-[repeating-conic-gradient(#e2e8f0_0%_25%,transparent_0%_50%)] bg-[length:12px_12px]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={label}
            onError={() => setFailed(true)}
            className="max-h-36 w-full object-contain"
          />
        </a>
      )}
      <small className="truncate text-[10px] text-tt-ink-soft" title={path}>
        {path}
      </small>
    </figure>
  );
}

export function LocalEngineReviewSection({ lastJobId = null }: { lastJobId?: string | null }) {
  const [inputJobId, setInputJobId] = useState(lastJobId ?? "");
  const [activeJobId, setActiveJobId] = useState<string | null>(lastJobId ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewData, setReviewData] = useState<EngineReviewResponse | null>(null);

  useEffect(() => {
    if (lastJobId) {
      setInputJobId(lastJobId);
      setActiveJobId(lastJobId);
    }
  }, [lastJobId]);

  const fetchReview = useCallback(async (jobId: string, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/ai/jobs/${encodeURIComponent(jobId)}/review`, {
        cache: "no-store",
        signal,
      });
      const payload = (await response.json().catch(() => ({}))) as EngineReviewResponse & { error?: string };
      if (!response.ok) {
        setReviewData(null);
        setError(typeof payload.error === "string" ? payload.error : `검토 정보를 불러오지 못했습니다. (${response.status})`);
        return;
      }
      setReviewData(payload);
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") return;
      setReviewData(null);
      setError("엔진 서버에 연결하지 못했습니다.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeJobId) {
      setReviewData(null);
      setError(null);
      return;
    }
    const controller = new AbortController();
    void fetchReview(activeJobId, controller.signal);
    return () => controller.abort();
  }, [activeJobId, fetchReview]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = inputJobId.trim();
    if (!trimmed) {
      setActiveJobId(null);
      setReviewData(null);
      setError(null);
      return;
    }
    setActiveJobId(trimmed);
  };

  const savedRevision = reviewData?.approval ? reviewData.approvedReview : reviewData?.latest;
  const judgment = savedRevision?.judgment ?? null;
  const evaluation = judgment?.evaluation ?? null;
  const verdict = useMemo(() => (evaluation ? evaluateReviewItems(evaluation) : null), [evaluation]);
  const safetyPassed = safetyPassedOf(judgment);
  const steps = useMemo(() => reviewData?.job?.steps ?? [], [reviewData?.job?.steps]);
  const imageSteps = useMemo(
    () => steps.filter((step) => /^(mascot|partner|background|integrated)(-\d+)?$/.test(step.name)),
    [steps],
  );
  const resolvedJobId = reviewData?.job?.id ?? activeJobId ?? "";

  const judgmentRows = useMemo(() => {
    if (!evaluation) return [];
    const rawScores = judgment?.value?.scores ?? [];
    const adjustments = judgment?.adjustments ?? [];
    const seen = new Set<string>();
    const rows: {
      id: string;
      label: string;
      value: number | boolean;
      reason: string;
      bad: boolean;
      adjustment?: EngineJudgmentAdjustment;
    }[] = [];

    const take = (id: string, label: string) => {
      const entry = evaluation.items[id];
      if (!entry) return;
      seen.add(id);
      const bad = typeof entry.value === "boolean" ? !entry.value : entry.value <= 2;
      const adjustment = adjustments.find((c) => c.item === id);
      const raw = rawScores.find((c) => c.item === id);
      const changed = raw && !Object.is(raw.value, entry.value);
      rows.push({
        id,
        label,
        value: entry.value,
        reason: changed && adjustment ? adjustment.reason : entry.reason,
        bad,
        ...(changed && adjustment ? { adjustment } : {}),
      });
    };

    for (const item of RUBRIC_SCORE_ITEMS) take(item.id, `${item.number}. ${item.labelKo}`);
    for (const flag of RUBRIC_FAILURE_FLAGS) take(flag.id, `F${flag.number}. ${flag.labelKo}`);
    take(SAFETY_ITEM_ID, "안전");
    for (const id of Object.keys(evaluation.items).filter((k) => !seen.has(k))) {
      take(id, id);
    }
    return rows;
  }, [evaluation, judgment?.adjustments, judgment?.value?.scores]);

  return (
    <section aria-label="로컬 엔진 검토" className="grid gap-3 border-t border-tt-line pt-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold text-tt-ink-soft">로컬 엔진 검토 (읽기 전용)</h3>
        {activeJobId ? (
          <button
            type="button"
            onClick={() => void fetchReview(activeJobId)}
            disabled={loading}
            className="tt-press inline-flex items-center gap-1 rounded-lg border border-tt-line bg-tt-surface-faint px-2 py-1 text-[11px] font-semibold text-tt-ink hover:border-tt-line-strong disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>새로고침</span>
          </button>
        ) : null}
      </div>

      <form onSubmit={handleSubmit} className="flex gap-1.5">
        <input
          type="text"
          value={inputJobId}
          onChange={(e) => setInputJobId(e.target.value)}
          placeholder="로컬 엔진 작업 ID 입력"
          aria-label="로컬 작업 ID"
          className="min-w-0 flex-1 rounded-xl border border-tt-line bg-tt-surface-faint px-3 py-1.5 text-xs text-tt-ink placeholder:text-tt-ink-soft focus:border-tt-line-strong focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="tt-press shrink-0 rounded-xl border border-tt-line bg-tt-surface-quiet px-3 py-1.5 text-xs font-bold text-tt-ink hover:border-tt-line-strong disabled:opacity-50"
        >
          불러오기
        </button>
      </form>

      {!activeJobId ? (
        <p className="rounded-xl border border-tt-line bg-tt-surface-faint px-3 py-3 text-xs text-tt-ink-soft">
          최근 AI 작업 ID가 없습니다. 로컬 엔진 작업 ID를 입력해 검토 결과를 불러오세요.
        </p>
      ) : loading && !reviewData ? (
        <p className="rounded-xl border border-tt-line bg-tt-surface-faint px-3 py-3 text-xs text-tt-ink-soft">
          엔진 검토 정보를 불러오는 중...
        </p>
      ) : error ? (
        <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-200">
          {error}
        </p>
      ) : reviewData ? (
        <div className="grid gap-3">
          {/* 1. 검토 요약 & 메타 */}
          <div className="grid gap-1.5 rounded-xl border border-tt-line bg-tt-surface-faint p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-tt-ink-soft">
                {resolvedJobId} · {reviewData.job?.qualityMode ?? "-"} ·{" "}
                {judgment?.provider && judgment.model ? `${judgment.provider}:${judgment.model}` : "-"}
              </span>
              {savedRevision ? (
                <span className="rounded-md border border-tt-line bg-tt-surface px-1.5 py-0.5 text-[11px] font-bold text-tt-ink">
                  검토본 {savedRevision.revision}
                  {reviewData.approval ? " (승인됨)" : savedRevision.discard ? " (폐기 기록)" : ""}
                </span>
              ) : null}
            </div>
            {!savedRevision ? (
              <p className="text-tt-ink-soft">아직 저장된 검토본이 없습니다.</p>
            ) : judgment?.value?.summary ? (
              <p className="text-tt-ink">{judgment.value.summary}</p>
            ) : null}
          </div>

          {/* 2. AI 심사표 */}
          {evaluation && verdict ? (
            <div className="grid gap-2 rounded-xl border border-tt-line bg-tt-surface-faint p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <strong className="text-tt-ink">AI 심사표</strong>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${
                      verdict.passed
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {verdict.passed ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : <XCircle className="h-3 w-3" aria-hidden="true" />}
                    <span>{verdict.passed ? "합격" : "불합격"}</span>
                  </span>
                  {verdict.goodCount > 0 ? (
                    <span className="text-[11px] font-semibold text-tt-ink-soft">좋음 {verdict.goodCount}개</span>
                  ) : null}
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${
                    safetyPassed
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {safetyPassed ? <ShieldCheck className="h-3 w-3" aria-hidden="true" /> : <ShieldAlert className="h-3 w-3" aria-hidden="true" />}
                  <span>{safetyPassed ? "안전 통과" : "안전 미통과"}</span>
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-tt-line text-[11px] text-tt-ink-soft">
                      <th className="py-1 pr-2 font-semibold">항목</th>
                      <th className="py-1 pr-2 font-semibold">판정</th>
                      <th className="py-1 font-semibold">사유</th>
                    </tr>
                  </thead>
                  <tbody>
                    {judgmentRows.map((row) => (
                      <tr
                        key={row.id}
                        className={`border-b border-tt-line/60 last:border-b-0 ${
                          row.bad ? "bg-rose-500/5 text-rose-700 dark:text-rose-300" : ""
                        }`}
                      >
                        <td className="py-1.5 pr-2 align-top font-medium text-tt-ink">
                          <div>{row.label}</div>
                          {row.adjustment ? (
                            <div className="text-[10px] text-tt-ink-soft">
                              모델 판정 {formatScoreValue(row.adjustment.judge)} → {formatScoreValue(row.adjustment.final)}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-1.5 pr-2 align-top whitespace-nowrap font-semibold">
                          <span className="inline-flex items-center gap-1">
                            {row.bad ? <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
                            <span>{formatScoreValue(row.value)}</span>
                          </span>
                        </td>
                        <td className="py-1.5 align-top text-tt-ink-soft">{row.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {verdict.failures.length > 0 ? (
                <ul className="grid gap-0.5 border-t border-tt-line pt-2 text-[11px] text-rose-600 dark:text-rose-400">
                  {verdict.failures.map((failure) => (
                    <li key={failure}>• {failure}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {/* 3. 실측 수치 */}
          {judgment?.measured ? (
            <div className="grid gap-1 rounded-xl border border-tt-line bg-tt-surface-faint p-3 text-xs">
              <strong className="text-tt-ink">실측 수치</strong>
              {judgment.measured.screenshot ? (
                <p className="text-tt-ink-soft">
                  스크린샷 {judgment.measured.screenshot.scale}× · {judgment.measured.screenshot.width}×{judgment.measured.screenshot.height}px
                </p>
              ) : null}
              {judgment.measured.canvases && Object.keys(judgment.measured.canvases).length > 0 ? (
                <p className="text-tt-ink-soft">
                  캔버스{" "}
                  {Object.entries(judgment.measured.canvases)
                    .map(([role, size]) => `${roleLabel(role)} ${size.width}×${size.height}`)
                    .join(" · ")}
                </p>
              ) : null}
              {judgment.measured.face ? (
                <p className="text-tt-ink-soft">
                  얼굴 {judgment.measured.face.diameter}px
                  {judgment.measured.face.roles.length > 0
                    ? ` · ${judgment.measured.face.roles.map((face) => `${roleLabel(face.role)} ${face.diameter}px`).join(" · ")}`
                    : ""}
                </p>
              ) : null}
            </div>
          ) : null}

          {/* 4. 생성 원본 vs 코드 처리 결과 이미지 비교 */}
          <div className="grid gap-2 rounded-xl border border-tt-line bg-tt-surface-faint p-3 text-xs">
            <strong className="text-tt-ink">이미지 원본과 처리 결과</strong>
            {imageSteps.length === 0 ? (
              <p className="text-tt-ink-soft">기록된 이미지 생성 단계가 없습니다.</p>
            ) : (
              <div className="grid gap-2.5">
                {imageSteps.map((step, index) => {
                  const images = (step.outputs ?? []).filter((p) => /\.(png|jpe?g|webp)$/i.test(p));
                  const originals = images.filter((p) => p.startsWith("generated/"));
                  const processed = images.filter((p) => p.startsWith("processed/"));
                  return (
                    <article key={`${step.name}-${index}`} className="grid gap-1.5 rounded-xl border border-tt-line bg-tt-surface p-2.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-tt-ink">{stepLabel(step.name)}</span>
                        <span className="text-tt-ink-soft">{step.status}</span>
                      </div>
                      {step.error?.message ? (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400">{step.error.message}</p>
                      ) : null}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {originals.length > 0 ? (
                          originals.map((path) => (
                            <ReviewImageTile key={path} jobId={resolvedJobId} path={path} label="AI 생성 원본" />
                          ))
                        ) : (
                          <ReviewImageTile jobId={resolvedJobId} label="AI 생성 원본" />
                        )}
                        {processed.length > 0 ? (
                          processed.map((path) => (
                            <ReviewImageTile key={path} jobId={resolvedJobId} path={path} label="코드 처리 결과" />
                          ))
                        ) : (
                          <ReviewImageTile jobId={resolvedJobId} label="코드 처리 결과" />
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* 5. 단계 및 소요 시간 표 */}
          {steps.length > 0 ? (
            <details className="rounded-xl border border-tt-line bg-tt-surface-faint p-3 text-xs">
              <summary className="cursor-pointer font-bold text-tt-ink">
                단계 및 소요 시간 ({steps.length})
              </summary>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-tt-line text-[11px] text-tt-ink-soft">
                      <th className="py-1 pr-2 font-semibold">단계</th>
                      <th className="py-1 pr-2 font-semibold">상태</th>
                      <th className="py-1 pr-2 font-semibold">소요</th>
                      <th className="py-1 font-semibold">비고</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orderSteps(steps).map((step, index) => (
                      <tr
                        key={`${step.name}-${index}`}
                        className={`border-b border-tt-line/60 last:border-b-0 ${
                          step.status === "failed" ? "bg-rose-500/5 text-rose-700 dark:text-rose-300" : ""
                        }`}
                      >
                        <td className="py-1.5 pr-2 font-mono text-[11px] text-tt-ink">{stepLabel(step.name)}</td>
                        <td className="py-1.5 pr-2 text-tt-ink-soft">{step.status}</td>
                        <td className="py-1.5 pr-2 font-mono text-[11px] text-tt-ink-soft">
                          {formatDuration(step.startedAt, step.endedAt)}
                        </td>
                        <td className="py-1.5 text-tt-ink-soft">
                          {step.note}
                          {step.error?.message ? (
                            <span className="text-rose-600 dark:text-rose-400">
                              {step.note ? " / " : ""}
                              {step.error.code ? `${step.error.code}: ` : ""}
                              {step.error.message}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
