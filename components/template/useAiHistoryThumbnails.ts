import { useCallback, useEffect, useRef, useState } from "react";
import { readLastPlatform } from "@/components/project/lastPlatform";
import type { AiHistoryDto } from "@/lib/theme/server/aiGenerationHistory";
import { getAiHistoryThumbnail } from "./aiHistoryRecord";

/** 구운 그림의 blob URL. `"failed"`면 만들지 못해 서버가 준 대표 이미지로 대신한다. */
export type AiHistoryThumbnail = { url: string } | "failed";

/**
 * AI 이력 카드의 합성 썸네일. 화면에 들어온 카드만(`request`) 한 번에 하나씩 굽는다.
 * 작업마다 에셋을 받아 합성하므로 동시에 돌리면 모바일에서 화면이 멈춘다.
 */
export function useAiHistoryThumbnails() {
  const [thumbnails, setThumbnails] = useState<Record<string, AiHistoryThumbnail>>({});
  const session = useRef<{ controller: AbortController; requested: Set<string>; queue: Promise<void>; urls: string[] } | null>(null);

  useEffect(() => () => {
    session.current?.controller.abort();
    session.current?.urls.forEach((url) => URL.revokeObjectURL(url));
    session.current = null;
  }, []);

  const request = useCallback((item: AiHistoryDto) => {
    const active = (session.current ??= { controller: new AbortController(), requested: new Set(), queue: Promise.resolve(), urls: [] });
    if (active.requested.has(item.jobId)) return;
    active.requested.add(item.jobId);
    const { signal } = active.controller;
    active.queue = active.queue.then(async () => {
      if (signal.aborted) return;
      const blob = await getAiHistoryThumbnail(item, readLastPlatform(), signal).catch((error) => {
        if (!signal.aborted) console.error(error);
        return null;
      });
      if (signal.aborted) return;
      if (!blob) {
        setThumbnails((current) => ({ ...current, [item.jobId]: "failed" }));
        return;
      }
      const url = URL.createObjectURL(blob);
      active.urls.push(url);
      setThumbnails((current) => ({ ...current, [item.jobId]: { url } }));
    });
  }, []);

  return { thumbnails, request };
}
