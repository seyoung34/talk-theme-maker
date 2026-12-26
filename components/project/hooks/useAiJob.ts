"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import {
    AiEngineClientError, createAiJob, fetchAiEngineConfig, loadFixtureEngineResult, summarizeJobProgress,
    type AiJobFileArrival, type EditableKind, type EngineRevisionSummary, type EngineRevisionResponse, type AiBubbleStructureOption,
    type EngineJobStatus, type EngineProgress, type EngineProgressReady,
} from "@/lib/theme/engineResult/client";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";

import { editableKindLabels } from "@/lib/theme/engineResult/editTargets";
import { createFirstPreviewReporter, trackAiGenerationStarted } from "@/lib/analytics/aiFunnel";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { saveRequestPreview } from "../aiRequestPreview";
import { useAiJobState } from "./useAiJobState";
import { clearActiveJob } from "./aiActiveJob";
import { useAiRestore, useAiSessionRecovery } from "./useAiRestore";
import { useAiRevisionPolling } from "./useAiRevisionPolling";
import { useAiGenerationPolling } from "./useAiGenerationPolling";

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

/** 저장해 둔 AI 결과를 다시 불러오는 동안의 상태. `preview`는 지금까지 도착한 파일이다. */
export type AiRestoreState = {
  jobId: string;
  status: "loading" | "error";
  preview?: { manifest: EngineResultManifest; files: Map<string, Blob> };
  retry: () => void;
};

/** 불러오기 한 번. 다른 불러오기가 시작되면 이 세션의 호출은 모두 무시된다. */
export type AiRestoreSession = {
  signal: AbortSignal;
  onFile: (arrival: AiJobFileArrival) => void;
  /** 받은 결과를 `staged`로 올린다. 패널이 같은 파일을 다시 받지 않는다. */
  done: (result: { manifest: EngineResultManifest; files: Map<string, Blob> }) => void;
  fail: () => void;
  cancel: () => void;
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

/**
 * Manage AI theme generation requests, polling, result downloads, and progress state
 * above the drawer UI so header progress and toggle badges stay active even when
 * the side panel is closed or unmounted.
 */
export function useAiJob(options: UseAiJobOptions = {}) {
  const state = useAiJobState(options);
  const {
    thread, threadJobId, appendThread, resolveIntent, setThread, setThreadJobId,
    platformRef, panelOpenRef, metricRef, generationFailure, setGenerationFailure, failGeneration,
    enabled, panelOpen, config, setConfig, configError, setConfigError, activeJobId,
    submittedRequest, setSubmittedRequest, submitting, setSubmitting, pollingJobId, jobStatus,
    setJobStatus, downloading, error, setError, notice, setNotice, staged, setStaged, partial,
    cancelled, setCancelled, applied, setApplied, unreadReady, setUnreadReady, canRetry, setCanRetry,
  } = state;
  useEffect(() => {
    if (!staged || (staged.source === "engine" && threadJobId && threadJobId !== staged.jobId)) return;
    const id = `${staged.jobId}:plan:${staged.manifest.revision}`;
    setThread(prev => prev.some(entry => entry.id === id) ? prev : [...prev, { id, at: new Date().toISOString(), kind: "plan" as const, text: [staged.manifest.plan.titleKo, staged.manifest.plan.summaryKo].filter(Boolean).join(" · ") || "테마 결과를 준비했어요." }].filter((_, index, all) => index === 0 || index >= all.length - 59));
  }, [setThread, staged, threadJobId]);
  const recovery = useAiRestore(state);
  const { restore, restoreRef, beginRestore, cancelRestore } = recovery;
  const {
    revisionPhase, setRevisionPhase, submitRevision, confirmRevision, retryRevision,
    cancelRevisionPolling, pauseRevisionPolling, clearRevision, resumeRevision,
  } = useAiRevisionPolling(state, recovery);
  const lastInputRef = useRef<AiJobSubmitPayload | null>(null);

  useEffect(() => {
    if (panelOpen) {
      setUnreadReady(false);
    }
  }, [panelOpen, setUnreadReady]);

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
  }, [enabled, activeJobId, panelOpen, revisionPhase.phase, setConfig, setConfigError]);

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
  }, [enabled, activeJobId, setConfig]);

  const { startPolling, stopPolling, resume } = useAiGenerationPolling(state, recovery);
  useAiSessionRecovery(state, recovery, options.restoredProject, resume);

  const submit = useCallback(
    async (payload: AiJobSubmitPayload): Promise<boolean> => {
      if (restoreRef.current?.status === "loading") return false;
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
        await saveRequestPreview(jobId, payload.files);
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
    [
      restoreRef, metricRef, setGenerationFailure, stopPolling, cancelRevisionPolling,
      setRevisionPhase, setSubmitting, setCancelled, setApplied, setUnreadReady,
      setError, setNotice, setJobStatus, setStaged, setThreadJobId,
      setThread, setSubmittedRequest, setCanRetry, options.platform, platformRef,
      startPolling, failGeneration, setConfig,
    ],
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
    setNotice(null);
  }, [metricRef, setCancelled, setError, setGenerationFailure, setNotice, stopPolling]);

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
  }, [
    metricRef, panelOpenRef, setApplied, setCancelled, setError,
    setGenerationFailure, setNotice, setStaged, setUnreadReady, stopPolling,
  ]);

  const markReadySeen = useCallback(() => {
    setUnreadReady(false);
  }, [setUnreadReady]);

  const markApplied = useCallback(() => {
    clearActiveJob();
    setUnreadReady(false);
    setApplied(true);
  }, [setApplied, setUnreadReady]);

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
    restore,
    restoring: restore?.status === "loading",
    beginRestore,
    cancelRestore,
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
