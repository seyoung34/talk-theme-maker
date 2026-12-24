import { useEffect, useRef, useState } from "react";
import type { AiHistoryDto } from "@/lib/theme/server/aiGenerationHistory";
import { mergePersonalAiHistory } from "./personalAiHistory";

export function usePersonalAiHistory(active: boolean) {
  const [history, setHistory] = useState<AiHistoryDto[]>([]);
  const started = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  useEffect(() => () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    started.current = false;
  }, []);
  useEffect(() => {
    if (!active || started.current) return;
    started.current = true;
    const controller = new AbortController();
    controllerRef.current = controller;
    void (async () => {
      try {
        let cursor: string | null = null;
        do {
          const response = await fetch(`/api/ai/jobs${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, { cache: "no-store", signal: controller.signal });
          if (!response.ok) break;
          const data: { items: AiHistoryDto[]; nextCursor: string | null } = await response.json();
          if (controller.signal.aborted) return;
          setHistory((current) => mergePersonalAiHistory(current, data.items));
          cursor = data.nextCursor;
        } while (cursor && !controller.signal.aborted);
      } catch { /* 로컬 템플릿은 서버 이력과 별도로 표시한다. */ }
    })();
  }, [active]);
  return history;
}
