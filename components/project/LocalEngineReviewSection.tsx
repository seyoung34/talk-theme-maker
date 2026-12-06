"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Clock, MinusCircle, RefreshCw, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";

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

const KIT_ROLE_LABELS: Record<string, string> = {
  tab_icon_friends: "친구 탭",
  tab_icon_friends_focused: "친구 탭(선택)",
  tab_icon_chats: "채팅 탭",
  tab_icon_chats_focused: "채팅 탭(선택)",
  tab_icon_now: "지금 탭",
  tab_icon_now_focused: "지금 탭(선택)",
  tab_icon_shopping: "쇼핑 탭",
  tab_icon_shopping_focused: "쇼핑 탭(선택)",
  tab_icon_more: "더보기 탭",
  tab_icon_more_focused: "더보기 탭(선택)",
  tab_icon_call: "통화 탭",
  tab_icon_call_focused: "통화 탭(선택)",
  tab_icon_piccoma: "피코마 탭",
  tab_icon_piccoma_focused: "피코마 탭(선택)",
  passcode_background: "잠금화면 배경",
  passcode_indicator_1: "잠금 표시 1",
  passcode_indicator_1_checked: "잠금 표시 1(선택)",
  passcode_indicator_2: "잠금 표시 2",
  passcode_indicator_2_checked: "잠금 표시 2(선택)",
  passcode_indicator_3: "잠금 표시 3",
  passcode_indicator_3_checked: "잠금 표시 3(선택)",
  passcode_indicator_4: "잠금 표시 4",
  passcode_indicator_4_checked: "잠금 표시 4(선택)",
  theme_icon: "테마 아이콘",
  profile_image_1: "프로필 이미지",
  profile_image_full_1: "프로필 배경 이미지",
};

type KitManifestItem = {
  slotId?: string;
  role?: string;
  platform?: string;
  file?: string;
  method?: string;
};

type KitManifestDoc = {
  items?: KitManifestItem[];
  errors?: string[];
  inputs?: {
    spec?: {
      passcodeSprite?: boolean;
    };
  };
};

type ReviewAssetEntry = {
  key: string;
  path: string;
  label: string;
  badge?: string;
  failed?: boolean;
};

type AssetViewTab = "all" | "original" | "processed";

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

function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "-";
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}초`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}분 ${secs}초`;
}

function formatDuration(startedAt?: string, endedAt?: string): string {
  if (!startedAt || !endedAt) return "-";
  const start = Date.parse(startedAt);
  const end = Date.parse(endedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return "-";
  return formatDurationMs(end - start);
}

function computeTotalDuration(steps: readonly EngineReviewStep[]): string {
  const starts = steps
    .map((step) => (step.startedAt ? Date.parse(step.startedAt) : NaN))
    .filter((value) => Number.isFinite(value));
  const ends = steps
    .map((step) => (step.endedAt ? Date.parse(step.endedAt) : NaN))
    .filter((value) => Number.isFinite(value));
  if (starts.length === 0 || ends.length === 0) return "-";
  return formatDurationMs(Math.max(...ends) - Math.min(...starts));
}

function stepStatusMeta(status: string): { label: string; toneClass: string; kind: "ok" | "fail" | "running" | "other" } {
  if (status === "succeeded" || status === "completed") {
    return { label: "성공", toneClass: "text-emerald-700 dark:text-emerald-300", kind: "ok" };
  }
  if (status === "failed") {
    return { label: "실패", toneClass: "text-rose-700 dark:text-rose-300", kind: "fail" };
  }
  if (status === "running") {
    return { label: "진행 중", toneClass: "text-tt-ink", kind: "running" };
  }
  if (status === "skipped") {
    return { label: "건너뜀", toneClass: "text-tt-ink-soft", kind: "other" };
  }
  if (status === "interrupted") {
    return { label: "중단", toneClass: "text-amber-700 dark:text-amber-300", kind: "other" };
  }
  return { label: status, toneClass: "text-tt-ink-soft", kind: "other" };
}

function reviewFileUrl(jobId: string, path: string): string {
  return `/api/ai/jobs/${encodeURIComponent(jobId)}/review-files/${path.split("/").map(encodeURIComponent).join("/")}`;
}

function ReviewImageTile({
  jobId,
  path,
  label,
  badge,
  failedStep,
}: {
  jobId: string;
  path?: string;
  label: string;
  badge?: string;
  failedStep?: boolean;
}) {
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
    <figure
      className={`flex flex-col gap-1.5 rounded-xl border p-2 ${
        failedStep ? "border-rose-500/40 bg-rose-500/5" : "border-tt-line bg-tt-surface"
      }`}
    >
      <figcaption className="flex items-center justify-between gap-1 text-[11px] font-bold text-tt-ink">
        <span className="min-w-0 truncate">{label}</span>
        {badge ? (
          <span
            className={`shrink-0 rounded border px-1 py-0.5 text-[10px] font-semibold leading-none ${
              failedStep
                ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                : "border-tt-line bg-tt-surface-faint text-tt-ink-soft"
            }`}
          >
            {badge}
          </span>
        ) : null}
      </figcaption>
      {failed ? (
        <div className="rounded-lg border border-tt-line bg-tt-surface-faint px-2 py-4 text-center text-xs text-tt-ink-soft">
          파일을 불러올 수 없습니다.
        </div>
      ) : (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          title={path}
          aria-label={`${label} 원본 크기로 열기`}
          className="block overflow-hidden rounded-lg border border-tt-line bg-[repeating-conic-gradient(#e2e8f0_0%_25%,transparent_0%_50%)] bg-[length:12px_12px]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={label}
            onError={() => setFailed(true)}
            className="h-28 w-full object-contain"
          />
        </a>
      )}
      <small className="truncate font-mono text-[10px] text-tt-ink-soft" title={path}>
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
  const [kitManifests, setKitManifests] = useState<Record<string, KitManifestDoc>>({});
  const [assetViewTab, setAssetViewTab] = useState<AssetViewTab>("all");

  useEffect(() => {
    if (lastJobId) {
      setInputJobId(lastJobId);
      setActiveJobId(lastJobId);
    }
  }, [lastJobId]);

  const fetchReview = useCallback(async (jobId: string, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    setKitManifests({});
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

      const resolvedId = payload.job?.id ?? jobId;
      const manifestPaths = (payload.job?.steps ?? [])
        .flatMap((step) => step.outputs ?? [])
        .filter((output) => /^(kit\/kit-[^/]+)\/manifest\.json$/i.test(output));
      if (manifestPaths.length > 0) {
        const entries = await Promise.all(
          manifestPaths.map(async (manifestPath) => {
            try {
              const manifestResponse = await fetch(reviewFileUrl(resolvedId, manifestPath), {
                cache: "no-store",
                signal,
              });
              if (!manifestResponse.ok) return null;
              const doc = (await manifestResponse.json().catch(() => null)) as KitManifestDoc | null;
              if (!doc || typeof doc !== "object") return null;
              const kitDir = manifestPath.replace(/\/manifest\.json$/i, "");
              return [kitDir, doc] as const;
            } catch {
              return null;
            }
          }),
        );
        if (!signal?.aborted) {
          const loaded: Record<string, KitManifestDoc> = {};
          for (const entry of entries) {
            if (entry) loaded[entry[0]] = entry[1];
          }
          setKitManifests(loaded);
        }
      }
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
  const orderedSteps = useMemo(() => orderSteps(steps), [steps]);
  const resolvedJobId = reviewData?.job?.id ?? activeJobId ?? "";

  const { originalAssets, processedAssets } = useMemo(() => {
    const originals: ReviewAssetEntry[] = [];
    const processed: ReviewAssetEntry[] = [];
    const seenOriginal = new Set<string>();
    const seenProcessed = new Set<string>();

    for (const step of orderedSteps) {
      const outputs = (step.outputs ?? []).filter((output) => /\.(png|jpe?g|webp)$/i.test(output));
      const baseLabel = stepLabel(step.name);
      const isFailed = step.status === "failed";

      const stepOriginals = outputs.filter((output) => output.startsWith("generated/"));
      stepOriginals.forEach((path, index) => {
        if (seenOriginal.has(path)) return;
        seenOriginal.add(path);
        originals.push({
          key: `orig-${path}`,
          path,
          label: stepOriginals.length > 1 ? `${baseLabel} · 생성 원본 (${index + 1})` : `${baseLabel} · 생성 원본`,
          badge: isFailed ? "실패 단계" : undefined,
          failed: isFailed,
        });
      });

      const stepProcessed = outputs.filter((output) => output.startsWith("processed/"));
      stepProcessed.forEach((path, index) => {
        if (seenProcessed.has(path)) return;
        seenProcessed.add(path);
        processed.push({
          key: `proc-${path}`,
          path,
          label: stepProcessed.length > 1 ? `${baseLabel} · 후처리 (${index + 1})` : `${baseLabel} · 후처리`,
        });
      });
    }

    for (const [kitDir, kitDoc] of Object.entries(kitManifests)) {
      const items = kitDoc.items ?? [];
      const methods = new Set(items.map((item) => item.method).filter(Boolean));
      const kitSources: Array<{ path: string; label: string; enabled: boolean }> = [
        { path: `${kitDir}/sheet/sheet.png`, label: "키트 탭 아이콘 시트 원본", enabled: methods.has("generated-sheet") },
        { path: `${kitDir}/portrait/source.png`, label: "키트 프로필·아이콘 원본", enabled: methods.has("generated-portrait") },
        { path: `${kitDir}/lock-background/source.png`, label: "키트 잠금화면 배경 원본", enabled: methods.has("generated-lock-background") },
        { path: `${kitDir}/indicators/sheet.png`, label: "키트 잠금 표시 시트 원본", enabled: Boolean(kitDoc.inputs?.spec?.passcodeSprite) },
      ];
      for (const source of kitSources) {
        if (!source.enabled || seenOriginal.has(source.path)) continue;
        seenOriginal.add(source.path);
        originals.push({
          key: `kit-orig-${source.path}`,
          path: source.path,
          label: source.label,
          badge: "키트 원본",
        });
      }

      for (const item of items) {
        if (!item.file || !/\.(png|jpe?g|webp)$/i.test(item.file)) continue;
        const path = `${kitDir}/${item.file}`;
        if (seenProcessed.has(path)) continue;
        seenProcessed.add(path);
        const platformLabel =
          item.platform === "ios" ? "iOS" : item.platform === "android" ? "Android" : item.platform;
        const roleKo = KIT_ROLE_LABELS[item.role ?? ""] ?? item.role ?? item.slotId ?? item.file;
        processed.push({
          key: `kit-proc-${path}`,
          path,
          label: platformLabel ? `${platformLabel} · ${roleKo}` : roleKo,
          badge: platformLabel,
        });
      }
    }

    return { originalAssets: originals, processedAssets: processed };
  }, [kitManifests, orderedSteps]);

  const totalDuration = useMemo(() => computeTotalDuration(steps), [steps]);
  const stepSummaryCounts = useMemo(() => {
    let succeeded = 0;
    let failed = 0;
    for (const step of steps) {
      if (step.status === "succeeded" || step.status === "completed") succeeded += 1;
      else if (step.status === "failed") failed += 1;
    }
    return { succeeded, failed };
  }, [steps]);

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

          {/* 4. 생성 원본 vs 후처리 완료 에셋 */}
          <div className="grid gap-3 rounded-xl border border-tt-line bg-tt-surface-faint p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-tt-ink">생성 원본 / 후처리 에셋</strong>
              <div className="inline-flex rounded-lg border border-tt-line bg-tt-surface p-0.5 text-[11px]" role="tablist" aria-label="에셋 분류 보기">
                {(
                  [
                    { id: "all", label: `전체 보기 (${originalAssets.length + processedAssets.length})` },
                    { id: "original", label: `생성 원본 (${originalAssets.length})` },
                    { id: "processed", label: `후처리 완료 (${processedAssets.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={assetViewTab === tab.id}
                    onClick={() => setAssetViewTab(tab.id)}
                    className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                      assetViewTab === tab.id ? "bg-tt-surface-quiet text-tt-ink" : "text-tt-ink-soft hover:text-tt-ink"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {originalAssets.length === 0 && processedAssets.length === 0 ? (
              <p className="text-tt-ink-soft">기록된 이미지 출력이 없습니다.</p>
            ) : (
              <div className="grid gap-3">
                {(assetViewTab === "all" || assetViewTab === "original") && (
                  <section aria-label="생성 원본 에셋" className="grid gap-2">
                    <h4 className="text-[11px] font-bold text-tt-ink">
                      생성 원본 에셋 ({originalAssets.length})
                    </h4>
                    {originalAssets.length === 0 ? (
                      <p className="text-tt-ink-soft">생성 원본 이미지가 없습니다.</p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                        {originalAssets.map((asset) => (
                          <ReviewImageTile
                            key={asset.key}
                            jobId={resolvedJobId}
                            path={asset.path}
                            label={asset.label}
                            badge={asset.badge}
                            failedStep={asset.failed}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {(assetViewTab === "all" || assetViewTab === "processed") && (
                  <section aria-label="후처리 완료 에셋" className="grid gap-2">
                    <h4 className="text-[11px] font-bold text-tt-ink">
                      후처리 완료 에셋 ({processedAssets.length})
                    </h4>
                    {processedAssets.length === 0 ? (
                      <p className="text-tt-ink-soft">후처리 완료 이미지가 없습니다.</p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                        {processedAssets.map((asset) => (
                          <ReviewImageTile
                            key={asset.key}
                            jobId={resolvedJobId}
                            path={asset.path}
                            label={asset.label}
                            badge={asset.badge}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </div>
            )}
          </div>

          {/* 5. 단계 및 소요 시간 표 */}
          {steps.length > 0 ? (
            <section aria-label="단계 및 소요 시간" className="grid gap-2 rounded-xl border border-tt-line bg-tt-surface-faint p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-tt-ink">단계 및 소요 시간 ({steps.length})</strong>
                <span className="text-[11px] font-semibold text-tt-ink-soft">
                  총 소요 시간 {totalDuration} · 성공 {stepSummaryCounts.succeeded}건 · 실패 {stepSummaryCounts.failed}건
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-tt-line text-[11px] text-tt-ink-soft">
                      <th className="py-1 pr-2 font-semibold">단계</th>
                      <th className="py-1 pr-2 font-semibold">상태</th>
                      <th className="py-1 pr-2 font-semibold">소요 시간</th>
                      <th className="py-1 font-semibold">비고 / 에러</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orderedSteps.map((step, index) => {
                      const statusMeta = stepStatusMeta(step.status);
                      return (
                        <tr
                          key={`${step.name}-${index}`}
                          className={`border-b border-tt-line/60 last:border-b-0 ${
                            step.status === "failed" ? "bg-rose-500/5 text-rose-700 dark:text-rose-300" : ""
                          }`}
                        >
                          <td className="py-1.5 pr-2 align-top font-mono text-[11px] whitespace-nowrap text-tt-ink">
                            {stepLabel(step.name)}
                          </td>
                          <td className={`py-1.5 pr-2 align-top whitespace-nowrap font-semibold ${statusMeta.toneClass}`}>
                            <span className="inline-flex items-center gap-1">
                              {statusMeta.kind === "ok" ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              ) : statusMeta.kind === "fail" ? (
                                <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              ) : statusMeta.kind === "running" ? (
                                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              ) : (
                                <MinusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              )}
                              <span>{statusMeta.label}</span>
                            </span>
                          </td>
                          <td className="py-1.5 pr-2 align-top font-mono text-[11px] whitespace-nowrap text-tt-ink-soft">
                            {formatDuration(step.startedAt, step.endedAt)}
                          </td>
                          <td className="py-1.5 align-top whitespace-normal break-words text-tt-ink-soft">
                            {step.note ? <span>{step.note}</span> : null}
                            {step.error?.message ? (
                              <span className="block font-mono text-[11px] text-rose-600 dark:text-rose-400">
                                {step.error.code ? `${step.error.code}: ` : ""}
                                {step.error.message}
                              </span>
                            ) : null}
                            {!step.note && !step.error?.message ? "-" : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
