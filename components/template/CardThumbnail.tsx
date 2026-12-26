import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CardThumbnailState } from "./useCardThumbnails";

/**
 * 내 테마 카드의 그림. 화면 가까이 들어오면 합성 썸네일을 요청한다.
 * 그림이 올 때까지 같은 비율의 스켈레톤을 두고, 디코딩이 끝난 그림을 그 위로 서서히 보인다. 다른 모양의 임시 그림은 두지 않는다.
 */
export function CardThumbnail({ thumbnail, fallback, onVisible }: { thumbnail?: CardThumbnailState; /** 굽지 못했을 때 대신 보일 것. */ fallback?: ReactNode; onVisible: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const latest = useRef(onVisible);
  latest.current = onVisible;
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    // 숨겨진 쪽(모바일/데스크톱 중 하나)은 교차하지 않으므로 요청하지 않는다.
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      latest.current();
    }, { rootMargin: "200px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const failed = thumbnail === "failed";
  const url = failed ? undefined : thumbnail?.url;
  const isLoading = !failed && (!url || loadedUrl !== url);
  return (
    <div ref={ref} data-card-thumbnail={failed ? "failed" : url ? "ready" : "pending"} className={`aspect-[16/15] overflow-hidden bg-[var(--tt-surface-quiet)] ${isLoading ? "skeleton-shimmer" : ""}`}>
      {failed ? fallback : null}
      {/* 구운 blob 주소라 next/image 최적화 대상이 아니다. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="" decoding="async" onLoad={() => setLoadedUrl(url)} className={`h-full w-full object-cover transition-opacity duration-300 motion-reduce:transition-none ${isLoading ? "opacity-0" : "opacity-100"}`} /> : null}
    </div>
  );
}
