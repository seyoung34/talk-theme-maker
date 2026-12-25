import { useEffect, useRef } from "react";
import type { AiHistoryThumbnail } from "./useAiHistoryThumbnails";

/** AI 이력 카드의 그림. 화면에 들어오면 합성 썸네일을 요청하고, 구워지기 전에는 준비 중 표시를 둔다. */
export function AiHistoryCardVisual({ thumbnail, fallbackUrl, onVisible }: { thumbnail?: AiHistoryThumbnail; fallbackUrl?: string | null; onVisible: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const latest = useRef(onVisible);
  latest.current = onVisible;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    // 숨겨진 쪽(모바일/데스크톱 중 하나)은 교차하지 않으므로 요청하지 않는다.
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      latest.current();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const src = thumbnail === "failed" ? fallbackUrl : thumbnail?.url;
  return (
    <div ref={ref} data-ai-history-thumbnail={thumbnail === undefined ? "pending" : thumbnail === "failed" ? "failed" : "ready"} className={`aspect-[16/15] bg-[var(--tt-surface-quiet)] ${thumbnail ? "" : "animate-pulse"}`}>
      {/* 구운 blob이거나 로그인한 사용자만 받는 API 주소라 next/image 최적화 대상이 아니다. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" decoding="async" className="h-full w-full object-cover" /> : null}
    </div>
  );
}
