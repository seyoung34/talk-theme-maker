"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { clearUrlAiJobId } from "@/components/project/aiJobUrl";
import { downloadAiJobResult } from "@/lib/theme/engineResult/client";
import { readAiThread, type AiThreadEntry } from "@/lib/theme/engineResult/aiProject";
import type { ThemePlatform } from "@/lib/theme/types";
import type { AiRestoreSession } from "./useAiJob";
import type { ApplyEngineResultOutcome } from "./useAiResultApply";

/**
 * 서버에 저장된 AI 결과를 받아 편집기에 적용한다.
 *
 * `jobId`는 부트스트랩이 빈 기본 상태를 만든 뒤에만 들어온다. 결과는 `onLoaded`나 `onFailed` 중 하나로 끝나고,
 * 그때까지 편집기는 로딩 화면을 유지한다. 실패하면 주소의 `?aiJob`을 남겨 새로고침으로도 다시 시도할 수 있게 한다.
 */
export function useAiHistoryResume({
  jobId,
  apply,
  onLoaded,
  onFailed,
  platform,
  beginRestore,
}: {
  jobId: string | null;
  apply: (manifest: unknown, files: ReadonlyMap<string, Blob>, options: { prompt: string; thread: AiThreadEntry[] }) => Promise<ApplyEngineResultOutcome>;
  onLoaded: (title: string) => void;
  onFailed: () => void;
  platform?: ThemePlatform;
  beginRestore?: (jobId: string, retry: () => void) => AiRestoreSession;
}) {
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  const current = useRef({ apply, onLoaded, onFailed, platform, beginRestore });
  current.current = { apply, onLoaded, onFailed, platform, beginRestore };
  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    const controller = new AbortController();
    const session = current.current.beginRestore?.(jobId, retry);
    // `AbortSignal.any`는 구형 인앱 브라우저에 없어 직접 잇는다.
    session?.signal.addEventListener("abort", () => controller.abort(), { once: true });
    const { signal } = controller;
    void (async () => {
      try {
        // 상세 확인과 매니페스트를 함께 시작하고, 파일은 상세 확인을 통과한 뒤에만 받는다.
        const gate = (async () => {
          const res = await fetch(`/api/ai/jobs/${encodeURIComponent(jobId)}/detail`, { cache: "no-store", signal });
          if (!res.ok) throw new Error("AI job detail unavailable");
          const detail = await res.json();
          if (cancelled || detail.cleanupState === "deleted" || detail.engineJobId !== jobId) throw new Error("AI job is no longer available");
          return detail;
        })();
        const platformNow = current.current.platform;
        const download = downloadAiJobResult(jobId, {
          signal,
          beforeFiles: () => gate,
          ...(session ? { onFile: session.onFile } : {}),
          ...(platformNow ? { priorityPlatform: platformNow } : {}),
        });
        download.catch(() => { /* 아래에서 처리한다. */ });
        const detail = await gate;
        const result = await download;
        if (cancelled) return;
        session?.done(result);
        const outcome = await current.current.apply(result.manifest, result.files, { prompt: detail.concept, thread: readAiThread(detail.thread) });
        if (cancelled) return;
        // 저장만 실패한 것은 이미 적용된 상태다. 자동 저장 안내는 저장하는 쪽이 따로 보인다.
        if (!outcome.ok && outcome.reason !== "autosave") throw new Error(`AI result was not applied: ${outcome.reason}`);
        clearUrlAiJobId();
        current.current.onLoaded(detail.titleKo?.trim() || result.manifest.plan?.titleKo?.trim() || "AI 테마");
      } catch (error) {
        if (cancelled) return;
        console.error(error);
        controller.abort();
        session?.cancel();
        current.current.onFailed();
      }
    })();
    return () => { cancelled = true; controller.abort(); session?.cancel(); };
  }, [jobId, attempt, retry]);
  return retry;
}
