"use client";

import { useCallback, useEffect, useRef } from "react";
import { downloadAiJobResult, fetchReadyAssets, getAiJobStatus, type EngineProgress } from "@/lib/theme/engineResult/client";

import { createFirstPreviewReporter, type AiEntry } from "@/lib/analytics/aiFunnel";
import type { AiPartialPreview } from "./useAiJob";
import type { AiJobState } from "./useAiJobState";
import { writeActiveJob, clearActiveJob } from "./aiActiveJob";
import type { AiRestoreControls } from "./useAiRestore";

export function useAiGenerationPolling({
  setPartial, setDownloading, setPollingJobId, setGenerationFailure, setCancelled,
  pollingJobIdRef, setError, setNotice, setJobStatus, setStaged, metricRef, setApplied,
  setUnreadReady, panelOpenRef, failGeneration, stagedJobIdRef, platformRef,
  setSubmittedRequest, setThreadJobId, setThread, setCanRetry,
}: AiJobState, { cancelRestore }: AiRestoreControls) {
  const previewController = useRef<AbortController | null>(null);
  const generationController = useRef<AbortController | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const generationEpoch = useRef(0);
  const stopPolling = useCallback(() => {
    cancelledRef.current = true;
    generationEpoch.current += 1;
    generationController.current?.abort();
    previewController.current?.abort();
    previewController.current = null;
    setPartial(null);
    cancelRestore();
    setDownloading(false);
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setPollingJobId(null);
  }, [cancelRestore, setDownloading, setPartial, setPollingJobId]);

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
            setNotice(null);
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
  }, [
    failGeneration, metricRef, panelOpenRef, pollingJobIdRef, setApplied,
    setCancelled, setDownloading, setError, setGenerationFailure, setJobStatus,
    setNotice, setPartial, setPollingJobId, setStaged, setUnreadReady,
  ]);

  const resume = useCallback(
    (input: { jobId: string; concept: string; quality?: number; startedAt?: number; entry?: AiEntry; automatic?: boolean }) => {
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
    [
      metricRef, platformRef, pollingJobIdRef, setApplied, setCanRetry,
      setJobStatus, setStaged, setSubmittedRequest, setThread, setThreadJobId,
      setUnreadReady, stagedJobIdRef, startPolling, stopPolling,
    ],
  );

  return { startPolling, stopPolling, resume };
}
