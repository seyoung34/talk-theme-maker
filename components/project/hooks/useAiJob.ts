"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AiEngineClientError,
  createAiJob,
  downloadAiJobResult,
  fetchAiEngineConfig,
  getAiJobStatus,
  loadFixtureEngineResult,
  summarizeJobProgress,
  type AiBubbleStructureOption,
  type AiEngineConfig,
  type EngineJobStatus,
} from "@/lib/theme/engineResult/client";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { aiActiveJobStorageKey } from "@/components/project/aiStartHandoff";

export type AiJobRequestMode = "create" | "followup";

export type AiJobSubmitPayload = {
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

export type AiSubmittedRequest = {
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
}): AiJobProgressSnapshot {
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
  const [cancelled, setCancelled] = useState(false);
  const [applied, setApplied] = useState(false);
  const [unreadReady, setUnreadReady] = useState(false);
  const [canRetry, setCanRetry] = useState(false);

  const pollTimerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const lastInputRef = useRef<AiJobSubmitPayload | null>(null);
  const pollingJobIdRef = useRef<string | null>(null);
  const stagedJobIdRef = useRef<string | null>(null);
  pollingJobIdRef.current = pollingJobId;
  stagedJobIdRef.current = staged?.source === "engine" ? staged.jobId : null;

  useEffect(() => {
    if (panelOpen) {
      setUnreadReady(false);
    }
  }, [panelOpen]);

  useEffect(() => {
    if (!enabled) return;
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
  }, [enabled]);

  const stopPolling = useCallback(() => {
    cancelledRef.current = true;
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setPollingJobId(null);
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const startPolling = useCallback((jobId: string, title: string, concept = title) => {
    cancelledRef.current = false;
    setCancelled(false);
    pollingJobIdRef.current = jobId;
    setPollingJobId(jobId);
    setError(null);
    setNotice(null);
    writeActiveJob({ jobId, concept, startedAt: Date.now() });

    let attempt = 0;

    const pollOnce = async () => {
      if (cancelledRef.current) return;
      try {
        const status = await getAiJobStatus(jobId);
        if (cancelledRef.current) return;
        setJobStatus(status);

        if (status.done) {
          pollingJobIdRef.current = null;
          setPollingJobId(null);
          clearActiveJob();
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
            setApplied(false);
            setUnreadReady(!panelOpenRef.current);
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
        pollingJobIdRef.current = null;
        setPollingJobId(null);
        clearActiveJob();
        setError(cause instanceof Error ? cause.message : "작업 상태를 조회하지 못했습니다.");
      }
    };

    void pollOnce();
  }, []);

  const resume = useCallback(
    (input: { jobId: string; concept: string }) => {
      const normalizedJobId = input.jobId.trim();
      if (!normalizedJobId) return;
      if (pollingJobIdRef.current === normalizedJobId || stagedJobIdRef.current === normalizedJobId) {
        return;
      }
      stopPolling();
      setApplied(false);
      setUnreadReady(false);
      setJobStatus(null);
      setStaged(null);
      setSubmittedRequest({
        concept: input.concept,
        createdAt: new Date().toISOString(),
        mode: "create",
      });
      setCanRetry(false);
      startPolling(normalizedJobId, input.concept.trim().slice(0, 24) || "AI 테마", input.concept);
    },
    [startPolling, stopPolling],
  );

  useEffect(() => {
    if (!enabled) return;
    if (pollingJobIdRef.current || stagedJobIdRef.current) return;
    const activeJob = readActiveJob();
    if (activeJob) {
      resume({ jobId: activeJob.jobId, concept: activeJob.concept });
    }
  }, [enabled, resume]);

  const submit = useCallback(
    async (payload: AiJobSubmitPayload): Promise<boolean> => {
      stopPolling();
      setSubmitting(true);
      setCancelled(false);
      setApplied(false);
      setUnreadReady(false);
      setError(null);
      setNotice(null);
      setJobStatus(null);
      setStaged(null);
      const mode = payload.mode ?? "create";
      setSubmittedRequest({ concept: payload.concept, createdAt: new Date().toISOString(), mode });
      lastInputRef.current = { ...payload, mode };
      setCanRetry(true);

      try {
        const { jobId } = await createAiJob({
          concept: payload.concept,
          quality: payload.quality,
          bubbleStructure: payload.bubbleStructure,
          references: payload.files,
          idempotencyKey: payload.idempotencyKey,
        });
        startPolling(jobId, payload.concept.trim().slice(0, 24) || "AI 테마", payload.concept);
        return true;
      } catch (cause) {
        if (cause instanceof AiEngineClientError && cause.code === "ENGINE_NOT_CONFIGURED") {
          setConfig({ engineConfigured: false, engineHost: null });
        }
        clearActiveJob();
        setError(cause instanceof Error ? cause.message : "AI 테마 생성 요청에 실패했습니다.");
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [startPolling, stopPolling],
  );

  const retry = useCallback(async (): Promise<boolean> => {
    if (!lastInputRef.current) return false;
    return submit(lastInputRef.current);
  }, [submit]);

  const cancel = useCallback(() => {
    stopPolling();
    clearActiveJob();
    setError(null);
    setCancelled(true);
    setNotice("진행 중인 상태 확인을 취소했습니다.");
  }, [stopPolling]);

  const loadFixture = useCallback(() => {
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
  }, []);

  const markReadySeen = useCallback(() => {
    setUnreadReady(false);
  }, []);

  const markApplied = useCallback(() => {
    clearActiveJob();
    setUnreadReady(false);
    setApplied(true);
  }, []);

  const lastJobId = pollingJobId ?? jobStatus?.id ?? (staged?.source === "engine" ? staged.jobId : null);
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
      }),
    [applied, cancelled, downloading, error, jobStatus, pollingJobId, staged, submitting, unreadReady],
  );

  return {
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
