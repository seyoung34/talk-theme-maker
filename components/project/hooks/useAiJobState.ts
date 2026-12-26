"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AiEngineClientError, type AiEngineConfig, type EngineJobStatus } from "@/lib/theme/engineResult/client";
import { type AiThreadEntry } from "@/lib/theme/engineResult/aiProject";

import { classifyAiFailure, type AiFailureKind } from "@/lib/theme/engineResult/failureKind";
import { createFirstPreviewReporter } from "@/lib/analytics/aiFunnel";
import type { UseAiJobOptions, AiSubmittedRequest, AiStagedResult, AiPartialPreview } from "./useAiJob";

export function useAiJobState(options: UseAiJobOptions) {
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
  const [partial, setPartial] = useState<AiPartialPreview | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [applied, setApplied] = useState(false);
  const [unreadReady, setUnreadReady] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const pollingJobIdRef = useRef<string | null>(null);
  const stagedJobIdRef = useRef<string | null>(null);
  pollingJobIdRef.current = pollingJobId;
  stagedJobIdRef.current = staged?.source === "engine" ? staged.jobId : null;
  const activeJobId = pollingJobId ?? (staged?.source === "engine" ? staged.jobId : null) ?? jobStatus?.id ?? options.restoredProject?.jobId ?? null;

  return {
    threadJobId, setThreadJobId, thread, setThread, appendThread,
    resolveIntent, platformRef, metricRef, generationFailure,
    setGenerationFailure, failGeneration, enabled, panelOpen, panelOpenRef,
    config, setConfig, configError, setConfigError, submittedRequest,
    setSubmittedRequest, submitting, setSubmitting, pollingJobId, setPollingJobId,
    jobStatus, setJobStatus, downloading, setDownloading, error,
    setError, notice, setNotice, staged, setStaged,
    partial, setPartial, cancelled, setCancelled, applied,
    setApplied, unreadReady, setUnreadReady, canRetry, setCanRetry,
    pollingJobIdRef, stagedJobIdRef, activeJobId,
  };
}

export type AiJobState = ReturnType<typeof useAiJobState>;
