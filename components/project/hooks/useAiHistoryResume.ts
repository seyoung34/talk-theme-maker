"use client";
import { useEffect, useRef, useState } from "react";
import { downloadAiJobResult } from "@/lib/theme/engineResult/client";
import { readAiThread, type AiThreadEntry } from "@/lib/theme/engineResult/aiProject";
import type { ThemePlatform } from "@/lib/theme/types";
import type { AiRestoreSession } from "./useAiJob";
import type { ApplyEngineResultOutcome } from "./useAiResultApply";

const LOCAL_EDITS_KEPT = Symbol("local-edits-kept");

export function useAiHistoryResume({
  ready,
  apply,
  notice,
  hasLocalEdits,
  currentJobId,
  confirmOverwrite,
  platform,
  beginRestore,
}: {
  ready: boolean;
  apply: (manifest: unknown, files: ReadonlyMap<string, Blob>, options: { prompt: string; thread: AiThreadEntry[] }) => Promise<ApplyEngineResultOutcome>;
  notice: (text: string) => void;
  hasLocalEdits?: () => boolean;
  currentJobId?: () => string | undefined;
  confirmOverwrite?: (message: string) => boolean;
  platform?: ThemePlatform;
  beginRestore?: (jobId: string, retry: () => void) => AiRestoreSession;
}) {
  const started = useRef(false);
  /** 재시도는 URL의 `aiJob`을 지운 뒤에도 같은 작업을 다시 연다. */
  const retryId = useRef<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const current = useRef({ apply, notice, hasLocalEdits, currentJobId, confirmOverwrite, platform, beginRestore });
  current.current = { apply, notice, hasLocalEdits, currentJobId, confirmOverwrite, platform, beginRestore };
  useEffect(() => {
    if (!ready || started.current) return;
    const id = retryId.current ?? new URL(window.location.href).searchParams.get("aiJob");
    if (!id) return;
    started.current = true;
    let cancelled = false;
    const controller = new AbortController();
    const session = current.current.beginRestore?.(id, () => {
      retryId.current = id;
      started.current = false;
      setAttempt(value => value + 1);
    });
    // `AbortSignal.any`는 구형 인앱 브라우저에 없어 직접 잇는다.
    session?.signal.addEventListener("abort", () => controller.abort(), { once: true });
    const { signal } = controller;
    void (async () => {
      try {
        // 상세 확인과 매니페스트를 함께 시작하고, 파일은 상세·덮어쓰기 확인을 통과한 뒤에만 받는다.
        const gate = (async () => {
          const res = await fetch(`/api/ai/jobs/${encodeURIComponent(id)}/detail`,{ cache:"no-store", signal });
          if (!res.ok) throw new Error();
          const detail = await res.json();
          if (detail.cleanupState === "deleted" || detail.engineJobId !== id) throw new Error();
          if (cancelled) throw new Error();
          const dirty = current.current.hasLocalEdits?.() ?? false;
          const activeJobId = current.current.currentJobId?.();
          if (dirty) {
            const sameJob = activeJobId === id;
            const message = sameJob
              ? "이 기기에 직접 편집한 내용이 있어요. AI 원본을 다시 불러올까요?"
              : "이 기기에 편집 중인 작업이 있어요. 다른 AI 원본을 불러오면 현재 로컬 수정과 다를 수 있어요. 계속할까요?";
            const ask = current.current.confirmOverwrite ?? (text => window.confirm(text));
            if (!ask(message)) throw LOCAL_EDITS_KEPT;
          }
          return detail;
        })();
        const platformNow = current.current.platform;
        const download = downloadAiJobResult(id, {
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
        const outcome = await current.current.apply(result.manifest,result.files,{ prompt: detail.concept, thread: readAiThread(detail.thread) });
        if (!outcome.ok) current.current.notice(outcome.reason === "comparison" ? "현재 편집 내용이 있어 자동 적용하지 않았어요. 작업을 저장한 뒤 새 프로젝트에서 다시 열어 주세요." : "AI 결과를 적용하지 못했어요. 다시 시도해 주세요.");
        else current.current.notice("저장된 AI 생성 결과를 불러왔어요.");
      } catch (error) {
        if (cancelled) return;
        if (error === LOCAL_EDITS_KEPT) {
          session?.cancel();
          current.current.notice("현재 로컬 편집 내용을 유지했어요.");
        } else if (!session?.signal.aborted) {
          session?.fail();
          current.current.notice("AI 작업을 불러오지 못했어요. 삭제되었거나 접근할 수 없는 작업일 수 있어요.");
        }
        controller.abort();
      }
      finally {
        if (!cancelled) {
          retryId.current = null;
          const url = new URL(window.location.href);
          if (url.searchParams.get("aiJob") === id) {
            url.searchParams.delete("aiJob");
            window.history.replaceState(window.history.state, "", url);
          }
        }
      }
    })();
    return () => { cancelled = true; started.current = false; controller.abort(); session?.cancel(); };
  },[ready, attempt]);
}
