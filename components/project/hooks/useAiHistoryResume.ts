"use client";
import { useEffect, useRef } from "react";
import { downloadAiJobResult } from "@/lib/theme/engineResult/client";
import { readAiThread, type AiThreadEntry } from "@/lib/theme/engineResult/aiProject";
import type { ApplyEngineResultOutcome } from "./useAiResultApply";

export function useAiHistoryResume({ ready, apply, notice }: {
  ready: boolean;
  apply: (manifest: unknown, files: ReadonlyMap<string, Blob>, options: { prompt: string; thread: AiThreadEntry[] }) => Promise<ApplyEngineResultOutcome>;
  notice: (text: string) => void;
}) {
  const started = useRef(false);
  const current = useRef({ apply, notice });
  current.current = { apply, notice };
  useEffect(() => {
    if (!ready || started.current) return;
    const id = new URL(window.location.href).searchParams.get("aiJob");
    if (!id) return;
    started.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/ai/jobs/${encodeURIComponent(id)}/detail`,{ cache:"no-store" });
        if (!res.ok) throw new Error();
        const detail = await res.json();
        if (detail.cleanupState === "deleted" || detail.engineJobId !== id) throw new Error();
        const result = await downloadAiJobResult(id);
        if (cancelled) return;
        const outcome = await current.current.apply(result.manifest,result.files,{ prompt: detail.concept, thread: readAiThread(detail.thread) });
        if (!outcome.ok) current.current.notice(outcome.reason === "comparison" ? "현재 편집 내용이 있어 자동 적용하지 않았어요. 작업을 저장한 뒤 새 프로젝트에서 다시 열어 주세요." : "AI 결과를 적용하지 못했어요. 다시 시도해 주세요.");
        else current.current.notice("저장된 AI 생성 결과를 불러왔어요.");
      } catch { if (!cancelled) current.current.notice("AI 작업을 불러오지 못했어요. 삭제되었거나 접근할 수 없는 작업일 수 있어요."); }
      finally {
        if (!cancelled) {
          const url = new URL(window.location.href);
          if (url.searchParams.get("aiJob") === id) {
            url.searchParams.delete("aiJob");
            window.history.replaceState(window.history.state, "", url);
          }
        }
      }
    })();
    return () => { cancelled = true; started.current = false; };
  },[ready]);
}
