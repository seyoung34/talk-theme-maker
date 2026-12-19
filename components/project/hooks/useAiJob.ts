"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AiEngineClientError,
  createAiJob,
  downloadAiJobResult,
  fetchAiEngineConfig,
  fetchReadyAssets,
  getAiJobStatus,
  loadFixtureEngineResult,
  summarizeJobProgress,
  requestAiRevision,
  type EditableKind,
  type EngineRevisionSummary,
  type EngineRevisionResponse,
  type AiBubbleStructureOption,
  type AiEngineConfig,
  type EngineJobStatus,
  type EngineProgress,
  type EngineProgressReady,
} from "@/lib/theme/engineResult/client";
import { revisionReasonKo, type AiThreadEntry } from "@/lib/theme/engineResult/aiProject";
import { revisionSnapshot } from "@/lib/theme/engineResult/revisionSnapshot";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { aiActiveJobStorageKey } from "@/components/project/aiStartHandoff";

import { classifyAiFailure, type AiFailureKind } from "@/lib/theme/engineResult/failureKind";
import { editableKindLabels } from "@/lib/theme/engineResult/editTargets";
import { createFirstPreviewReporter, createRevisionResultReporter, trackAiInteraction, trackAiGenerationStarted, type AiEntry } from "@/lib/analytics/aiFunnel";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
export type AiJobRequestMode = "create" | "followup";
export type AiRevisionInput = { baseManifestRevision?: number; jobId: string; instruction: string; selectedKind?: EditableKind; confirmedKinds?: EditableKind[] };
export type AiRevisionStaged = { jobId: string; revision: EngineRevisionSummary; manifest: EngineResultManifest; files: Map<string, Blob>; changedSlotIds: string[]; since: number; chargedCredits?: number };
export type AiRevisionPhase =
  | { phase: "idle" | "asking" }
  | { phase: "confirm"; input: AiRevisionInput; response: Extract<EngineRevisionResponse, { status: "confirm" | "ready" }> }
  | { phase: "answered"; input: AiRevisionInput; response: Extract<EngineRevisionResponse, { status: "unsupported" | "nothing" | "busy" }> }
  | { phase: "running" | "downloading"; revision: EngineRevisionSummary; chargedCredits?: number }
  | { phase: "staged"; staged: AiRevisionStaged }
  | { phase: "failed"; status?: number; message: string; revision?: EngineRevisionSummary };
type RevisionOptions = { appliedRevision: number; chargedCredits?: number; reuse?: ReadonlyMap<string, Blob> };

export type AiJobSubmitPayload = {
  styleTemplateId?: string;
  concept: string;
  quality: number;
  bubbleStructure: AiBubbleStructureOption;
  files: File[];
  mode?: AiJobRequestMode;
  targetJobId?: string;
  idempotencyKey?: string;
};

export type AiStagedResult = {
  source: "engine" | "fixture";
  jobId: string;
  title: string;
  manifest: EngineResultManifest;
  files: Map<string, Blob>;
};

/**
 * Preview-only layer for a job that is still running. It is never written to the editor RoleDraft, autosave, undo or the AI baseline;
 * the final manifest (`staged`) stays the single source of truth. `files` maps assetPath -> Blob for the ready items received so far.
 */
export type AiPartialPreview = {
  plan?: EngineProgress["plan"];
  aiBackground?: EngineProgress["aiBackground"];
  ready: EngineProgressReady[];
  files: Map<string, Blob>;
  /** Set once, the first time the engine reports `bubbles.final === true`; the bubble compose input is frozen from then on. */
  bubbles?: NonNullable<EngineProgress["bubbles"]>;
};

export type AiSubmittedRequest = {
  quality?: number;
  concept: string;
  createdAt: string;
  mode: AiJobRequestMode;
};

export type AiJobProgressState =
  | "idle"
  | "submitting"
  | "queued"
  | "running"
  | "downloading"
  | "ready"
  | "failed"
  | "cancelled";

export type AiJobProgressSnapshot = {
  state: AiJobProgressState;
  text: string;
  busy: boolean;
  hasUnreadReady: boolean;
};

export type UseAiJobOptions = {
  restoredProject?: import("@/lib/theme/engineResult/aiProject").AiProjectState;
  platform?: import("@/lib/theme/types").ThemePlatform;
  enabled?: boolean;
  panelOpen?: boolean;
};

/**
 * Derive a header/badge progress summary from the current AI job state.
 */
export function deriveAiJobProgress(input: {
  submitting: boolean;
  downloading: boolean;
  pollingJobId: string | null;
  jobStatus: EngineJobStatus | null;
  error: string | null;
  cancelled: boolean;
  staged: AiStagedResult | null;
  applied: boolean;
  hasUnreadReady: boolean;
  revisionPhase?: AiRevisionPhase;
}): AiJobProgressSnapshot {
  const revision = input.revisionPhase;
  if (revision?.phase === "running" || revision?.phase === "downloading" || revision?.phase === "asking") {
    const labels = editableKindLabels;
    return { state: "running", text: revision.phase === "running" ? `수정 중 · ${revision.revision.targets.map((k) => labels[k]).join(", ")}` : "수정 결과 준비 중", busy: true, hasUnreadReady: false };
  }
  if (revision?.phase === "staged") return { state: "ready", text: "수정 결과 준비됨", busy: false, hasUnreadReady: input.hasUnreadReady };
  if (revision?.phase === "failed") return { state: "failed", text: revision.message, busy: false, hasUnreadReady: false };
  if (input.submitting) {
    return { state: "submitting", text: "요청 보내는 중", busy: true, hasUnreadReady: false };
  }
  if (input.downloading) {
    return { state: "downloading", text: "결과 파일 다운로드 중", busy: true, hasUnreadReady: false };
  }
  if (input.pollingJobId !== null) {
    if (!input.jobStatus || input.jobStatus.status === "created") {
      return { state: "queued", text: "생성 대기 중", busy: true, hasUnreadReady: false };
    }
    if (input.jobStatus.status === "failed") {
      return { state: "failed", text: "생성 실패", busy: false, hasUnreadReady: false };
    }
    // 완료 상태와 단계 사이 공백 문구는 패널과 같은 규칙을 사용한다.
    const summary = summarizeJobProgress(input.jobStatus);
    return { state: "running", text: summary.text, busy: true, hasUnreadReady: false };
  }
  if (input.error || input.jobStatus?.status === "failed") {
    return { state: "failed", text: "생성 실패", busy: false, hasUnreadReady: false };
  }
  if (input.cancelled) {
    return { state: "cancelled", text: "", busy: false, hasUnreadReady: false };
  }
  if (input.staged && !input.applied) {
    return {
      state: "ready",
      text: "결과 준비됨",
      busy: false,
      hasUnreadReady: input.hasUnreadReady,
    };
  }
  return { state: "idle", text: "", busy: false, hasUnreadReady: false };
}

const ACTIVE_JOB_TTL_MS = 30 * 60_000;

type ActiveJobRecord = {
  jobId: string;
  concept: string;
  startedAt: number;
};

function writeActiveJob(record: ActiveJobRecord): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(aiActiveJobStorageKey, JSON.stringify(record));
  } catch {
    // ignore storage errors
  }
}

function clearActiveJob(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(aiActiveJobStorageKey);
  } catch {
    // ignore storage errors
  }
}

function readActiveJob(now = Date.now()): ActiveJobRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(aiActiveJobStorageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveJobRecord> | null;
    if (
      !parsed ||
      typeof parsed.jobId !== "string" ||
      !parsed.jobId.trim() ||
      typeof parsed.concept !== "string" ||
      typeof parsed.startedAt !== "number" ||
      !Number.isFinite(parsed.startedAt) ||
      now - parsed.startedAt > ACTIVE_JOB_TTL_MS
    ) {
      window.sessionStorage.removeItem(aiActiveJobStorageKey);
      return null;
    }
    return { jobId: parsed.jobId, concept: parsed.concept, startedAt: parsed.startedAt };
  } catch {
    return null;
  }
}

/**
 * Manage AI theme generation requests, polling, result downloads, and progress state
 * above the drawer UI so header progress and toggle badges stay active even when
 * the side panel is closed or unmounted.
 */
export function useAiJob(options: UseAiJobOptions = {}) {
  const [threadJobId, setThreadJobId] = useState(options.restoredProject?.jobId);
  const [thread, setThread] = useState<AiThreadEntry[]>(options.restoredProject?.thread ?? (options.restoredProject?.prompt ? [{ id: "initial", at: options.restoredProject.appliedAt, kind: "user", text: options.restoredProject.prompt }] : []));
  const appendThread = useCallback((kind: AiThreadEntry["kind"], text: string, intent?: AiThreadEntry["intent"], id = crypto.randomUUID()) => {
    setThread(prev => {
      if (prev.some(entry => entry.id === id)) return prev;
      const previous = kind === "user" ? prev.map(entry => entry.intent?.resolution === "pending" ? { ...entry, intent: { ...entry.intent, resolution: "expired" as const } } : entry) : prev;
      return [...previous, { id, at: new Date().toISOString(), kind, text, ...(intent ? { intent } : {}) }].filter((_, index, all) => index === 0 || index >= all.length - 59);
    });
  }, []);
  const resolveIntent = useCallback((resolution: "confirmed" | "edited" | "cancelled") => {
    setThread(prev => prev.map(entry => entry.intent?.resolution === "pending" ? { ...entry, intent: { ...entry.intent, resolution } } : entry));
  }, []);
  const threadScope = useRef(options.restoredProject?.jobId);
  useEffect(() => {
    const project = options.restoredProject;
    if (threadScope.current !== project?.jobId) {
      threadScope.current = project?.jobId;
      if (!project) { setThread([]); setThreadJobId(undefined); }
      if (project && threadJobId !== project.jobId) {
        setThreadJobId(project.jobId);
        setThread(project.thread ?? (project.prompt ? [{ id: "initial", at: project.appliedAt, kind: "user", text: project.prompt }] : []));
      }
    }
  }, [options.restoredProject, threadJobId]);
  const platformRef = useRef(options.platform ?? "unknown");
  platformRef.current = options.platform ?? "unknown";
  const metricRef = useRef<ReturnType<typeof createFirstPreviewReporter> | null>(null);
  const [generationFailure, setGenerationFailure] = useState<{ kind: AiFailureKind; status?: number } | null>(null);
  const failGeneration = useCallback((cause: unknown, issueKind?: string) => {
    const kind = classifyAiFailure({ code: cause instanceof AiEngineClientError ? cause.code : undefined, status: cause instanceof AiEngineClientError ? cause.status : undefined, kind: issueKind, network: cause instanceof TypeError });
    setGenerationFailure(cause instanceof AiEngineClientError && cause.status === 402 ? { kind, status: 402 } : { kind });
    metricRef.current?.report("failed", kind);
  }, []);
  const hydrationEpoch = useRef(0);
  const enabled = options.enabled ?? true;
  const panelOpen = options.panelOpen ?? false;
  const panelOpenRef = useRef(panelOpen);
  panelOpenRef.current = panelOpen;

  const [config, setConfig] = useState<AiEngineConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [submittedRequest, setSubmittedRequest] = useState<AiSubmittedRequest | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pollingJobId, setPollingJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<EngineJobStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [staged, setStaged] = useState<AiStagedResult | null>(null);
  useEffect(() => {
    if (!staged) return;
    const id = `${staged.jobId}:plan:${staged.manifest.revision}`;
    setThread(prev => prev.some(entry => entry.id === id) ? prev : [...prev, { id, at: new Date().toISOString(), kind: "plan" as const, text: [staged.manifest.plan.titleKo, staged.manifest.plan.summaryKo].filter(Boolean).join(" · ") || "테마 결과를 준비했어요." }].filter((_, index, all) => index === 0 || index >= all.length - 59));
  }, [staged]);
  const [partial, setPartial] = useState<AiPartialPreview | null>(null);
  const previewController = useRef<AbortController | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [applied, setApplied] = useState(false);
  const [unreadReady, setUnreadReady] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [revisionPhase, setRevisionPhase] = useState<AiRevisionPhase>({ phase: "idle" });
  const generationController = useRef<AbortController | null>(null);
  const revisionController = useRef<AbortController | null>(null);
  const hydrationController = useRef<AbortController | null>(null);
  const stagedRef = useRef(staged);
  stagedRef.current = staged;
  const revisionCache = useRef<{ jobId: string; files: Map<string, Blob> } | null>(null);
  const revisionEpoch = useRef(0);
  const revisionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revisionReporter = useRef<ReturnType<typeof createRevisionResultReporter> | undefined>(undefined);
  const reportedRevisionIds = useRef(new Set<string>());
  const revisionReporters = useRef(new Map<string, ReturnType<typeof createRevisionResultReporter>>());
  const lastRevisionRef = useRef<{ input: AiRevisionInput; key: string; opts: RevisionOptions } | null>(null);
  const cancelRevisionPolling = useCallback(() => {
    revisionEpoch.current += 1;
    revisionController.current?.abort();
    if (revisionTimer.current !== null) clearTimeout(revisionTimer.current);
    revisionTimer.current = null;
  }, []);
  useEffect(() => cancelRevisionPolling, [cancelRevisionPolling]);
  const clearRevision = useCallback(() => {
    revisionReporter.current?.("cancelled"); revisionReporter.current = undefined;
    cancelRevisionPolling(); lastRevisionRef.current = null;
    setRevisionPhase({ phase: "idle" });
  }, [cancelRevisionPolling]);
  const pollRevision = useCallback((jobId: string, revisionId: string, opts: RevisionOptions) => {
    const epoch = revisionEpoch.current;
    let attempt = 0;
    let errors = 0;
    const poll = async () => {
      try {
        const status = await getAiJobStatus(jobId);
        if (epoch !== revisionEpoch.current) return;
        const revision = status.revisions?.find((r) => r.id === revisionId);
        if (!revision) throw new Error("수정 기록을 찾지 못했어요.");
        if (revision.state === "failed") {
          if (lastRevisionRef.current) lastRevisionRef.current = { ...lastRevisionRef.current, key: `rev-${crypto.randomUUID()}` };
          appendThread("result", revision.failures[0]?.whatKo ?? "수정에 실패했어요.", undefined, `rev-error-${revision.id}`);
          revisionReporter.current?.("failed");
          setRevisionPhase({ phase: "failed", message: `${revision.failures[0]?.whatKo ?? "수정에 실패했어요."} 사용한 크레딧이 있다면 자동 환불됩니다.`, revision }); return;
        }
        if ((revision.state === "succeeded" || revision.state === "partial") && revision.links?.manifest) {
          setRevisionPhase({ phase: "downloading", revision });
          const controller = new AbortController();
          revisionController.current = controller;
          const current = stagedRef.current;
          const reuse = new Map(opts.reuse);
          if (revisionCache.current?.jobId === jobId) for (const [sha, blob] of revisionCache.current.files) reuse.set(sha, blob);
          if (current?.jobId === jobId) for (const asset of current.manifest.assets) {
            const blob = current.files.get(asset.path);
            if (blob) reuse.set(asset.sha256, blob);
          }
          const result = await downloadAiJobResult(jobId, { since: opts.appliedRevision, reuse, signal: controller.signal });
          if (epoch !== revisionEpoch.current) return;
          if (revision.resultManifestRevision && result.manifest.revision !== revision.resultManifestRevision) throw new Error("이 버전의 이미지 보관본을 찾지 못했어요. 최신 결과로 바뀌지 않았어요.");
          if (!result.changes || result.changes.since !== opts.appliedRevision) throw new Error("변경된 슬롯 정보를 확인하지 못했어요.");
          const cached = new Map(reuse);
          for (const asset of result.manifest.assets) {
            const blob = result.files.get(asset.path);
            if (blob) cached.set(asset.sha256, blob);
          }
          revisionCache.current = { jobId, files: cached };
          appendThread("result", "수정 결과를 준비했어요.", undefined, `rev-result-${revision.id}`);
          revisionReporter.current?.("ready");
          const version = { jobId, revision, manifest: result.manifest, files: result.files, changedSlotIds: result.changes.slotIds, since: result.changes.since, chargedCredits: opts.chargedCredits };
          await revisionSnapshot(`${jobId}:${revision.id}`, version);
          if (epoch !== revisionEpoch.current) return;
          setRevisionPhase({ phase: "staged", staged: version });
          setUnreadReady(!panelOpenRef.current); return;
        }
        errors = 0;
        setRevisionPhase({ phase: "running", revision, chargedCredits: opts.chargedCredits });
        const delay = Math.min(5000, 3000 + Math.floor(++attempt / 3) * 1000) * (document.hidden ? 2 : 1);
        revisionTimer.current = setTimeout(() => { void poll(); }, delay);
      } catch (cause) {
        if (epoch !== revisionEpoch.current) return;
        if ((!(cause instanceof AiEngineClientError) || cause.status >= 500) && errors < 3) {
          revisionTimer.current = setTimeout(() => { void poll(); }, 1000 * 2 ** errors++);
          return;
        }
        if (epoch === revisionEpoch.current) revisionReporter.current?.("failed", classifyAiFailure(cause instanceof AiEngineClientError ? { code: cause.code, status: cause.status } : { network: true }));
        if (epoch === revisionEpoch.current) setRevisionPhase({ phase: "failed", status: cause instanceof AiEngineClientError ? cause.status : undefined, message: cause instanceof Error ? cause.message : "수정 상태를 확인하지 못했어요." });
      }
    };
    void poll();
  }, [appendThread]);
  const revisionSending = useRef(false);
  const missingBaseJobs = useRef(new Set<string>());
  const sendRevision = useCallback(async (input: AiRevisionInput, opts: RevisionOptions, key: string, isRetry = false): Promise<boolean> => {
    if (revisionSending.current) return false;
    revisionSending.current = true;
    cancelRevisionPolling();
    hydrationController.current?.abort();
    const epoch = revisionEpoch.current;
    lastRevisionRef.current = { input, opts, key };
    setRevisionPhase({ phase: "asking" });
    setCanRetry(false);
    if (!isRetry && !input.confirmedKinds?.length) appendThread("user", input.instruction);
    try {
      const { jobId, ...body } = input;
      let { response } = await requestAiRevision(jobId, { ...body, baseManifestRevision: missingBaseJobs.current.has(jobId) ? undefined : input.baseManifestRevision ?? opts.appliedRevision, dryRun: !input.confirmedKinds?.length, idempotencyKey: key });
      if (epoch !== revisionEpoch.current) return false;
      if (response.status === "ready" && response.targets.length === 1 && config?.billing && (config.billing.freeRevisionsRemaining ?? 0) > 0) {
        const confirmedKinds = response.targets;
        lastRevisionRef.current = { input: { ...input, confirmedKinds }, opts, key };
        ({ response } = await requestAiRevision(jobId, { ...body, baseManifestRevision: missingBaseJobs.current.has(jobId) ? undefined : input.baseManifestRevision ?? opts.appliedRevision, confirmedKinds, idempotencyKey: key }));
      }
      if (epoch !== revisionEpoch.current) return false;
      appendThread(response.status === "queued" ? "result" : "intent", response.status === "confirm" ? revisionReasonKo(response.reason) : response.status === "ready" ? response.targets.map(k => editableKindLabels[k]).join(", ") + " 바꾸기" : response.status === "queued" ? "수정을 시작했어요." : response.status === "unsupported" ? "AI로 바꿀 수 없는 항목이에요." : response.status === "nothing" ? "바꿀 대상을 찾지 못했어요." : "이미지를 바꾸는 중이에요.", response.status === "queued" ? undefined : { status: response.status, targets: response.status === "confirm" ? response.suggested : response.status === "ready" ? response.targets : [], preserved: "preserved" in response ? response.preserved : [], reason: response.status === "confirm" ? revisionReasonKo(response.reason) : undefined, resolution: "pending" });
      if (response.status !== "queued" && lastRevisionRef.current) lastRevisionRef.current.key = `rev-${crypto.randomUUID()}`;
      if (response.status === "confirm" || response.status === "ready") setRevisionPhase({ phase: "confirm", input, response });
      else if (response.status === "queued") {
        // The app reservation is authoritative; do not infer charges from stale config.
        opts = { ...opts, ...(missingBaseJobs.current.has(jobId) && response.revision.baseManifestRevision > 0 ? { appliedRevision: response.revision.baseManifestRevision } : {}), chargedCredits: response.chargedCredits };
        if (!reportedRevisionIds.current.has(response.revision.id)) {
          reportedRevisionIds.current.add(response.revision.id);
          revisionReporter.current = revisionReporters.current.get(response.revision.id) ?? createRevisionResultReporter();
          revisionReporters.current.set(response.revision.id, revisionReporter.current);
          for (const target of response.revision.targets.length ? response.revision.targets : ["auto" as const]) trackAiInteraction("ai_revision_submitted", { target, platform: platformRef.current, has_references: false, revision_index: opts.appliedRevision + 1 });
        }
        setRevisionPhase({ phase: "running", revision: response.revision, chargedCredits: opts.chargedCredits });
        pollRevision(jobId, response.revision.id, opts);
      } else setRevisionPhase({ phase: "answered", input, response });
      return true;
    } catch (cause) {
      if (cause instanceof AiEngineClientError && cause.code === "BASE_REVISION_NOT_FOUND") {
        missingBaseJobs.current.add(input.jobId);
        setNotice("기준 버전을 찾지 못해 다음 수정은 최신 버전을 기준으로 진행해요.");
      }
      // The paused request was refunded and closed server-side; reusing its key would hit "종료된 요청" (409).
      if (cause instanceof AiEngineClientError && (cause.code === "AI_INTAKE_PAUSED" || cause.status === 409) && lastRevisionRef.current?.key === key) lastRevisionRef.current = { input, opts, key: `rev-${crypto.randomUUID()}` };
      if (epoch === revisionEpoch.current) { const report = revisionReporter.current ?? createRevisionResultReporter(); report("failed", classifyAiFailure(cause instanceof AiEngineClientError ? { code: cause.code, status: cause.status } : { network: true })); }
      if (epoch === revisionEpoch.current) { appendThread("result", cause instanceof Error ? cause.message : "수정 요청에 실패했어요."); setRevisionPhase({ phase: "failed", status: cause instanceof AiEngineClientError ? cause.status : undefined, message: cause instanceof Error ? cause.message : "수정 요청에 실패했어요." }); }
      return false;
    }
    finally { revisionSending.current = false; }
  }, [cancelRevisionPolling, pollRevision, appendThread, config]);
  const submitRevision = useCallback((input: AiRevisionInput, opts: RevisionOptions) => sendRevision(input, opts, `rev-${crypto.randomUUID()}`), [sendRevision]);
  const confirmRevision = useCallback((kinds: EditableKind[]) => {
    const last = lastRevisionRef.current;
    return last ? submitRevision({ ...last.input, confirmedKinds: kinds }, last.opts) : Promise.resolve(false);
  }, [submitRevision]);
  const retryRevision = useCallback(() => {
    const last = lastRevisionRef.current;
    return last ? sendRevision(last.input, last.opts, last.key, true) : Promise.resolve(false);
  }, [sendRevision]);
  const resumeRevision = useCallback((jobId: string, revisionId: string, appliedRevision: number, chargedCredits?: number) => {
    revisionReporter.current = revisionReporters.current.get(revisionId) ?? createRevisionResultReporter();
    revisionReporters.current.set(revisionId, revisionReporter.current);
    cancelRevisionPolling(); hydrationController.current?.abort();
    const epoch = revisionEpoch.current;
    void revisionSnapshot<AiRevisionStaged>(`${jobId}:${revisionId}`).then(async stored => {
      const saved = stored ?? await revisionSnapshot<AiRevisionStaged>(jobId);
      if (epoch !== revisionEpoch.current) return;
      if (saved?.revision.id === revisionId) setRevisionPhase({ phase: "staged", staged: saved });
      else pollRevision(jobId, revisionId, { appliedRevision, chargedCredits });
    });
  }, [cancelRevisionPolling, pollRevision]);
  const pauseRevisionPolling = useCallback(() => {
    cancelRevisionPolling();
    setRevisionPhase({ phase: "idle" });
    setNotice("상태 확인만 멈췄어요. 수정은 엔진에서 계속돼요.");
  }, [cancelRevisionPolling]);

  const pollTimerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const generationEpoch = useRef(0);
  const lastInputRef = useRef<AiJobSubmitPayload | null>(null);
  const pollingJobIdRef = useRef<string | null>(null);
  const stagedJobIdRef = useRef<string | null>(null);
  pollingJobIdRef.current = pollingJobId;
  stagedJobIdRef.current = staged?.source === "engine" ? staged.jobId : null;
  const activeJobId = pollingJobId ?? (staged?.source === "engine" ? staged.jobId : null) ?? jobStatus?.id ?? options.restoredProject?.jobId ?? null;

  useEffect(() => {
    if (panelOpen) {
      setUnreadReady(false);
    }
  }, [panelOpen]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetchAiEngineConfig(activeJobId ?? undefined)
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
  }, [enabled, activeJobId, panelOpen, revisionPhase.phase]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const refresh = () => {
      void fetchAiEngineConfig(activeJobId ?? undefined).then(value => {
        if (active) setConfig(value);
      }).catch(() => { /* Keep the last known configuration if refresh fails. */ });
    };
    window.addEventListener("focus", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); };
  }, [enabled, activeJobId]);

  const stopPolling = useCallback(() => {
    cancelledRef.current = true;
    generationEpoch.current += 1;
    generationController.current?.abort();
    previewController.current?.abort();
    previewController.current = null;
    setPartial(null);
    hydrationController.current?.abort();
    setDownloading(false);
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setPollingJobId(null);
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const startPolling = useCallback((jobId: string, title: string, concept = title, startedAt = Date.now()) => {
    const epoch = ++generationEpoch.current;
    const isStale = () => cancelledRef.current || epoch !== generationEpoch.current;
    setGenerationFailure(null);
    cancelledRef.current = false;
    setCancelled(false);
    pollingJobIdRef.current = jobId;
    setPollingJobId(jobId);
    setError(null);
    setNotice(null);
    writeActiveJob({ jobId, concept, startedAt });

    let attempt = 0;

    // Incremental preview: download newly ready shas in the background into `cache`, shown only through `partial`.
    const cache = new Map<string, Blob>();
    const preview = new AbortController();
    previewController.current?.abort();
    previewController.current = preview;
    let latest: EngineProgress | null = null;
    let lastSeq = -1;
    let bubbles: AiPartialPreview["bubbles"];
    let fetchChain: Promise<unknown> = Promise.resolve();
    const dropPreview = () => {
      preview.abort();
      if (previewController.current === preview) previewController.current = null;
      setPartial(null);
    };
    const publishPartial = () => {
      if (isStale() || preview.signal.aborted || !latest) return;
      const files = new Map<string, Blob>();
      for (const item of latest.ready) {
        const blob = cache.get(item.sha256);
        if (blob) files.set(item.assetPath, blob);
      }
      setPartial({ plan: latest.plan, aiBackground: latest.aiBackground, ready: latest.ready, files, bubbles });
    };
    const applyProgress = (progress: EngineProgress | undefined) => {
      if (!progress || !Array.isArray(progress.ready) || progress.seq === lastSeq) return;
      lastSeq = progress.seq;
      latest = progress;
      if (!bubbles && progress.bubbles?.final === true) bubbles = progress.bubbles; // compose bubbles exactly once
      publishPartial();
      fetchChain = fetchChain
        .then(() => fetchReadyAssets(jobId, progress.ready, cache, preview.signal))
        .then(publishPartial, () => { /* best effort: the final download retries every file */ });
    };

    const pollOnce = async () => {
      if (isStale()) return;
      try {
        const status = await getAiJobStatus(jobId, { progress: true });
        if (isStale()) return;
        setJobStatus(status);
        if (!status.done) applyProgress(status.progress);

        if (status.done) {
          pollingJobIdRef.current = null;
          setPollingJobId(null);
          clearActiveJob();
          if (status.status === "failed") {
            dropPreview();
            failGeneration(undefined, status.issues[0]?.kind);
            const firstIssue = status.issues[0]?.whatKo;
            setError(`${firstIssue || "AI 테마 생성이 실패했습니다."} 사용한 크레딧이 있다면 자동 환불됩니다.`);
            return;
          }
          setDownloading(true);
          try {
            const controller = new AbortController();
            generationController.current = controller;
            await fetchChain; // settle in-flight preview fetches so the final download reuses them
            if (isStale() || controller.signal.aborted) return;
            const result = await downloadAiJobResult(jobId, { reuse: cache, signal: controller.signal });
            if (isStale() || controller.signal.aborted) return;
            dropPreview();
            setStaged({
              source: "engine",
              jobId,
              title,
              manifest: result.manifest,
              files: result.files,
            });
            metricRef.current?.report("ready");
            setApplied(false);
            setUnreadReady(!panelOpenRef.current);
            setNotice("결과를 불러왔습니다. 확인 후 /edit에 적용할 수 있습니다.");
          } catch (downloadCause) {
            if (!isStale()) {
              dropPreview();
              failGeneration(downloadCause);
              setError(downloadCause instanceof Error ? downloadCause.message : "결과를 가져오지 못했습니다.");
            }
          } finally {
            if (!isStale()) setDownloading(false);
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
        if (isStale()) return;
        pollingJobIdRef.current = null;
        setPollingJobId(null);
        clearActiveJob();
        dropPreview();
        failGeneration(cause);
        setError(cause instanceof Error ? cause.message : "작업 상태를 조회하지 못했습니다.");
      }
    };

    void pollOnce();
  }, [failGeneration]);

  const resume = useCallback(
    (input: { jobId: string; concept: string; quality?: number; startedAt?: number; entry?: AiEntry; automatic?: boolean }) => {
      hydrationEpoch.current += 1;
      const normalizedJobId = input.jobId.trim();
      if (!normalizedJobId) return;
      if (pollingJobIdRef.current === normalizedJobId || stagedJobIdRef.current === normalizedJobId) {
        return;
      }
      metricRef.current = input.automatic ? null : createFirstPreviewReporter({ entry: input.entry ?? "edit_panel", platform: platformRef.current, startedAt: input.startedAt ?? Date.now() });
      stopPolling();
      setApplied(false);
      setUnreadReady(false);
      setJobStatus(null);
      setStaged(null);
      setSubmittedRequest({
        concept: input.concept,
        quality: input.quality,
        createdAt: new Date().toISOString(),
        mode: "create",
      });
      setThreadJobId(normalizedJobId);
      setThread([{ id: crypto.randomUUID(), at: new Date().toISOString(), kind: "user", text: input.concept }]);
      setCanRetry(false);
      startPolling(normalizedJobId, input.concept.trim().slice(0, 24) || "AI 테마", input.concept, input.startedAt);
    },
    [startPolling, stopPolling],
  );

  useEffect(() => {
    if (!enabled) return;
    if (pollingJobIdRef.current || stagedJobIdRef.current) return;
    const activeJob = readActiveJob();
    if (activeJob) {
      resume({ jobId: activeJob.jobId, concept: activeJob.concept, startedAt: activeJob.startedAt, automatic: true });
    }
  }, [enabled, resume]);

  const restoredProject = options.restoredProject;
  const restoredJobId = restoredProject?.jobId;
  const restoredPrompt = restoredProject?.prompt;
  const restoredQuality = restoredProject?.quality;
  const restoredAt = restoredProject?.appliedAt;
  const restoredScopeRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (pollingJobIdRef.current) return;
    if (restoredScopeRef.current !== restoredJobId) {
      restoredScopeRef.current = restoredJobId;
      setJobStatus(null);
      if (stagedJobIdRef.current !== restoredJobId) {
        setStaged(null);
        stagedJobIdRef.current = null;
        setSubmittedRequest(null);
        setApplied(false);
      }
    }
    if (!enabled || !restoredJobId || stagedJobIdRef.current === restoredJobId) return;
    setSubmittedRequest(restoredPrompt?.trim() ? { concept: restoredPrompt, quality: restoredQuality, createdAt: restoredAt ?? new Date().toISOString(), mode: "create" } : null);
    setApplied(true);
    if (!panelOpen) return;
    const controller = new AbortController();
    hydrationController.current = controller;
    const epoch = hydrationEpoch.current;
    void downloadAiJobResult(restoredJobId, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted || epoch !== hydrationEpoch.current) return;
      setStaged({ source: "engine", jobId: restoredJobId, title: result.manifest.plan.titleKo ?? "AI 테마", manifest: result.manifest, files: result.files });
    }).catch(() => { /* Saved metadata remains usable when the engine is offline. */ });
    return () => controller.abort();
  }, [enabled, panelOpen, restoredJobId, restoredPrompt, restoredQuality, restoredAt]);

  const submit = useCallback(
    async (payload: AiJobSubmitPayload): Promise<boolean> => {
      hydrationEpoch.current += 1;
      const startedAt = Date.now();
      metricRef.current = null;
      setGenerationFailure(null);
      stopPolling();
      cancelRevisionPolling();
      setRevisionPhase({ phase: "idle" });
      setSubmitting(true);
      setCancelled(false);
      setApplied(false);
      setUnreadReady(false);
      setError(null);
      setNotice(null);
      setJobStatus(null);
      setStaged(null);
      setThreadJobId(undefined);
      setThread([{ id: crypto.randomUUID(), at: new Date().toISOString(), kind: "user", text: payload.concept }]);
      const mode = payload.mode ?? "create";
      setSubmittedRequest({ concept: payload.concept, quality: payload.quality, createdAt: new Date().toISOString(), mode });
      lastInputRef.current = { ...payload, mode };
      setCanRetry(true);

      try {
        const { jobId } = await createAiJob({
          platform: options.platform,
          concept: payload.concept,
          styleTemplateId: payload.styleTemplateId,
          quality: payload.quality,
          bubbleStructure: payload.bubbleStructure,
          references: payload.files,
          idempotencyKey: payload.idempotencyKey,
        });
        setThreadJobId(jobId);
        trackAiGenerationStarted({ entry: "edit_panel", platform: platformRef.current, has_references: payload.files.length > 0, reference_count: payload.files.length });
        metricRef.current = createFirstPreviewReporter({ entry: "edit_panel", platform: platformRef.current, startedAt });
        startPolling(jobId, payload.concept.trim().slice(0, 24) || "AI 테마", payload.concept, startedAt);
        return true;
      } catch (cause) {
        if (cause instanceof AiEngineClientError && cause.code === "ENGINE_NOT_CONFIGURED") {
          setConfig({ engineConfigured: false, engineHost: null });
        }
        if (cause instanceof AiEngineClientError && cause.code === "AI_INTAKE_PAUSED" && lastInputRef.current) lastInputRef.current = { ...lastInputRef.current, idempotencyKey: undefined };
        failGeneration(cause);
        trackAnalyticsEvent("ai_prompt_failed", { code: cause instanceof AiEngineClientError ? cause.code ?? "AI_PROMPT_FAILED" : "AI_PROMPT_FAILED" });
        clearActiveJob();
        setError(cause instanceof Error ? cause.message : "AI 테마 생성 요청에 실패했습니다.");
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [startPolling, stopPolling, cancelRevisionPolling, failGeneration, options.platform],
  );

  const retry = useCallback(async (): Promise<boolean> => {
    if (!lastInputRef.current) return false;
    return submit(lastInputRef.current);
  }, [submit]);

  const cancel = useCallback(() => {
    metricRef.current?.report("cancelled");
    setGenerationFailure(null);
    stopPolling();
    clearActiveJob();
    setError(null);
    setCancelled(true);
    setNotice("진행 중인 상태 확인을 취소했습니다.");
  }, [stopPolling]);

  const loadFixture = useCallback(() => {
    stopPolling();
    metricRef.current = null;
    setGenerationFailure(null);
    setError(null);
    setCancelled(false);
    try {
      const fixtureResult = loadFixtureEngineResult();
      setStaged({
        source: "fixture",
        jobId: fixtureResult.manifest.jobId,
        title: fixtureResult.manifest.plan.titleKo ?? "테스트 픽스처 테마",
        manifest: fixtureResult.manifest,
        files: fixtureResult.files,
      });
      setApplied(false);
      setUnreadReady(!panelOpenRef.current);
      setNotice("로컬 테스트 픽스처를 불러왔습니다. /edit에 적용해 흐름을 확인할 수 있습니다.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "픽스처를 불러오지 못했습니다.");
    }
  }, [stopPolling]);

  const markReadySeen = useCallback(() => {
    setUnreadReady(false);
  }, []);

  const markApplied = useCallback(() => {
    clearActiveJob();
    appendThread("result", "테마를 적용했어요.");
    setUnreadReady(false);
    setApplied(true);
  }, [appendThread]);

  const lastJobId = activeJobId;
  const isGenerating = submitting || pollingJobId !== null || downloading;

  const progress = useMemo(
    () =>
      deriveAiJobProgress({
        submitting,
        downloading,
        pollingJobId,
        jobStatus,
        error,
        cancelled,
        staged,
        applied,
        hasUnreadReady: unreadReady,
        revisionPhase,
      }),
    [applied, cancelled, downloading, error, jobStatus, pollingJobId, staged, submitting, unreadReady, revisionPhase],
  );

  return {
    dismissRevision: clearRevision,
    thread, threadJobId, appendThread, resolveIntent,
    revisionPhase, submitRevision, confirmRevision, retryRevision, cancelRevisionPolling: pauseRevisionPolling, clearRevision, resumeRevision,
    generationFailure,
    config,
    configError,
    submittedRequest,
    submitting,
    pollingJobId,
    jobStatus,
    downloading,
    isGenerating,
    error,
    notice,
    staged,
    partial,
    lastJobId,
    canRetry,
    progress,
    submit,
    resume,
    retry,
    cancel,
    loadFixture,
    markReadySeen,
    markApplied,
    setError,
    setNotice,
  };
}

export type UseAiJobReturn = ReturnType<typeof useAiJob>;
