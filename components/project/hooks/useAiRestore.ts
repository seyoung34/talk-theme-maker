"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { downloadAiJobResult } from "@/lib/theme/engineResult/client";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { readActiveJob } from "./aiActiveJob";
import type { AiJobState } from "./useAiJobState";
import type { AiRestoreState, AiRestoreSession, UseAiJobOptions } from "./useAiJob";
import type { useAiGenerationPolling } from "./useAiGenerationPolling";

/** 파일마다 편집기 전체를 다시 그리지 않도록 미리보기 갱신을 묶는 간격. */
const RESTORE_PREVIEW_INTERVAL_MS = 120;

export function useAiRestore({
  stagedJobIdRef, setStaged, setApplied, setUnreadReady,
}: AiJobState) {
  const [restore, setRestore] = useState<AiRestoreState | null>(null);
  const [restoreNonce, setRestoreNonce] = useState(0);
  const restoreRef = useRef<{ jobId: string; status: "loading" | "error"; controller: AbortController; timer?: ReturnType<typeof setTimeout> } | null>(null);
  const cancelRestore = useCallback(() => {
    const current = restoreRef.current;
    if (!current) return;
    current.controller.abort();
    if (current.timer !== undefined) clearTimeout(current.timer);
    restoreRef.current = null;
    setRestore(null);
  }, []);
  const beginRestore = useCallback((jobId: string, retry: () => void): AiRestoreSession => {
    cancelRestore();
    const entry: NonNullable<typeof restoreRef.current> = { jobId, status: "loading", controller: new AbortController() };
    restoreRef.current = entry;
    setRestore({ jobId, status: "loading", retry });
    const isCurrent = () => restoreRef.current === entry && entry.status === "loading";
    const files = new Map<string, Blob>();
    let manifest: EngineResultManifest | undefined;
    const publish = () => {
      entry.timer = undefined;
      if (isCurrent() && manifest) setRestore({ jobId, status: "loading", retry, preview: { manifest, files: new Map(files) } });
    };
    const settle = () => { if (entry.timer !== undefined) clearTimeout(entry.timer); entry.timer = undefined; };
    return {
      signal: entry.controller.signal,
      onFile: arrival => {
        if (!isCurrent()) return;
        manifest = arrival.manifest;
        for (const path of arrival.paths) files.set(path, arrival.blob);
        entry.timer ??= setTimeout(publish, RESTORE_PREVIEW_INTERVAL_MS);
      },
      done: result => {
        if (!isCurrent()) return;
        settle();
        restoreRef.current = null;
        setRestore(null);
        stagedJobIdRef.current = jobId;
        setStaged({ source: "engine", jobId, title: result.manifest.plan.titleKo ?? "AI 테마", manifest: result.manifest, files: result.files });
        setApplied(true);
        setUnreadReady(false);
      },
      fail: () => {
        if (!isCurrent()) return;
        settle();
        entry.status = "error";
        setRestore({ jobId, status: "error", retry: () => { if (restoreRef.current === entry) retry(); } });
      },
      cancel: () => {
        if (restoreRef.current !== entry) return;
        cancelRestore();
        setRestoreNonce(value => value + 1);
      },
    };
  }, [cancelRestore, setApplied, setStaged, setUnreadReady, stagedJobIdRef]);
  useEffect(() => () => { restoreRef.current?.controller.abort(); }, []);

  return { restore, restoreNonce, setRestoreNonce, restoreRef, beginRestore, cancelRestore };
}

export type AiRestoreControls = ReturnType<typeof useAiRestore>;

// 세션 작업을 먼저 재개해야 같은 렌더에서 프로젝트 이력을 중복 요청하지 않는다.
export function useAiSessionRecovery(
  { enabled, panelOpen, pollingJobIdRef, stagedJobIdRef, platformRef,
    setJobStatus, setStaged, setSubmittedRequest, setApplied }: AiJobState,
  { restoreNonce, setRestoreNonce, restoreRef, beginRestore, cancelRestore }: AiRestoreControls,
  restoredProject: UseAiJobOptions["restoredProject"],
  resume: ReturnType<typeof useAiGenerationPolling>["resume"],
) {
  useEffect(() => {
    if (!enabled) return;
    if (pollingJobIdRef.current || stagedJobIdRef.current) return;
    const activeJob = readActiveJob();
    if (activeJob) {
      resume({ jobId: activeJob.jobId, concept: activeJob.concept, startedAt: activeJob.startedAt, automatic: true });
    }
  }, [enabled, pollingJobIdRef, resume, stagedJobIdRef]);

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
      if (restoreRef.current?.status === "error" && restoreRef.current.jobId !== restoredJobId) cancelRestore();
      if (stagedJobIdRef.current !== restoredJobId) {
        setStaged(null);
        stagedJobIdRef.current = null;
        setSubmittedRequest(null);
        setApplied(false);
      } else if (restoredJobId && restoredPrompt?.trim()) {
        // 복원 세션이 결과를 먼저 올린 경우에도 원래 요청 문구는 채운다.
        setSubmittedRequest(previous => previous ?? { concept: restoredPrompt, quality: restoredQuality, createdAt: restoredAt ?? new Date().toISOString(), mode: "create" });
      }
    }
    if (!enabled || !restoredJobId || stagedJobIdRef.current === restoredJobId) return;
    setSubmittedRequest(restoredPrompt?.trim() ? { concept: restoredPrompt, quality: restoredQuality, createdAt: restoredAt ?? new Date().toISOString(), mode: "create" } : null);
    setApplied(true);
    if (!panelOpen) return;
    // 이미 불러오는 중이면(이어서 편집·내 템플릿 복원) 그 결과를 쓴다. 실패한 작업은 사용자가 재시도할 때만 다시 받는다.
    const current = restoreRef.current;
    if (current && (current.status === "loading" || current.jobId === restoredJobId)) return;
    const session = beginRestore(restoredJobId, () => { cancelRestore(); setRestoreNonce(value => value + 1); });
    const platform = platformRef.current;
    void downloadAiJobResult(restoredJobId, { signal: session.signal, onFile: session.onFile, ...(platform === "ios" || platform === "android" ? { priorityPlatform: platform } : {}) })
      .then(session.done, session.fail);
    const own = restoreRef.current;
    // 패널이 닫히거나 작업이 바뀌면 받던 것을 버린다(실패 안내는 남긴다).
    const cancelOwnedRestore = () => { if (restoreRef.current === own && own?.status === "loading") cancelRestore(); };
    return cancelOwnedRestore;
  }, [
    enabled, panelOpen, restoredJobId, restoredPrompt, restoredQuality,
    restoredAt, restoreNonce, beginRestore, cancelRestore, pollingJobIdRef,
    stagedJobIdRef, setSubmittedRequest, setApplied, restoreRef, platformRef,
    setJobStatus, setStaged, setRestoreNonce,
  ]);
}
