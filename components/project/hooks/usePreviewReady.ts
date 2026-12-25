"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { ThemePlatform, ThemeSection } from "@/lib/theme/types";

/**
 * 편집기의 첫 폰이 "보여 줘도 되는" 상태가 됐다는 신호. `/template` → `/edit` 전환이 도착 위치로 쓴다.
 * 저장 활성화나 편집 가능 여부와는 관계없다.
 */
export type PreviewReadySignal = {
  section: ThemeSection;
  platform: ThemePlatform;
  /** 폰 바깥 상자(`[data-preview-frame]`). */
  frame: HTMLElement;
  /** 신호를 보낸 순간의 뷰포트 좌표. */
  rect: DOMRect;
  /** 받지 못해 기본 배경으로 남은 이미지 수. 실패도 완료로 센다. */
  failedImages: number;
};

/** 준비를 알리지 못하고 끝난 이유. `timeout`은 전체 기한 초과, `cancelled`는 끝나기 전에 프리뷰가 사라진 것이다. */
export type PreviewUnsettledReason = "timeout" | "cancelled";

const stableTolerancePx = 0.5;
const stableFrames = 2;
/** 프리뷰가 마운트된 때부터 글꼴·이미지·캔버스·자리 멈춤까지 모두 합친 기한. */
export const previewReadyDeadlineMs = 3_000;

/**
 * 장면이 정해진 뒤 글꼴·이미지 디코드를 기다리고, 폰의 rect가 연속 두 프레임 멈추면 `onReady`를 부른다.
 * 기한을 넘기거나 그 전에 사라지면 `onUnsettled`를 부른다. 마운트당 둘 중 하나만, 한 번만 온다.
 * 초안 적용과 뷰포트 확정은 호출부가 보장한다(그 전에는 프리뷰 자체가 마운트되지 않는다).
 */
export function usePreviewReady({ frameRef, section, platform, sceneSettled, onReady, onUnsettled }: {
  frameRef: RefObject<HTMLElement | null>;
  section: ThemeSection;
  platform: ThemePlatform;
  sceneSettled: boolean;
  onReady?: (signal: PreviewReadySignal) => void;
  onUnsettled?: (reason: PreviewUnsettledReason) => void;
}) {
  const endedRef = useRef(false);
  const mountedRef = useRef(false);
  const deadlineAtRef = useRef<number | null>(null);
  const onUnsettledRef = useRef(onUnsettled);
  onUnsettledRef.current = onUnsettled;

  // 기한은 장면·섹션이 바뀌어도 다시 시작하지 않는다. 끝나지 않는 디코드와 계속되는 리사이즈가 같은 기한을 쓴다.
  useEffect(() => {
    mountedRef.current = true;
    const giveUp = (reason: PreviewUnsettledReason) => {
      if (endedRef.current) return;
      endedRef.current = true;
      onUnsettledRef.current?.(reason);
    };
    deadlineAtRef.current ??= performance.now() + previewReadyDeadlineMs;
    const timer = setTimeout(() => giveUp("timeout"), Math.max(0, deadlineAtRef.current - performance.now()));
    return () => {
      mountedRef.current = false;
      clearTimeout(timer);
      // Strict Mode는 곧바로 다시 마운트한다. 정말 사라진 것인지 확인한 뒤에 알린다.
      queueMicrotask(() => {
        if (!mountedRef.current) giveUp("cancelled");
      });
    };
  }, []);

  useEffect(() => {
    if (!onReady || !sceneSettled || endedRef.current) return;
    let active = true;
    let raf = 0;

    const measure = (failedImages: number) => {
      let previous: DOMRect | undefined;
      let stable = 0;
      const tick = () => {
        const frame = frameRef.current;
        if (!active || endedRef.current || !frame) return;
        const rect = frame.getBoundingClientRect();
        const still = previous && rect.width > 0 && rect.height > 0 && !isBeingAnimated(frame)
          && (["left", "top", "width", "height"] as const).every((key) => Math.abs(rect[key] - previous![key]) <= stableTolerancePx);
        stable = still ? stable + 1 : 0;
        previous = rect;
        if (stable >= stableFrames) {
          endedRef.current = true;
          onReady({ section, platform, frame, rect, failedImages });
          return;
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };

    void (async () => {
      await document.fonts?.ready;
      const frame = frameRef.current;
      if (!active || endedRef.current || !frame) return;
      const results = await Promise.all(collectImageUrls(frame).map(decodeImage));
      if (active && !endedRef.current) measure(results.filter((decoded) => !decoded).length);
    })();

    return () => {
      active = false;
      cancelAnimationFrame(raf);
    };
  }, [frameRef, onReady, platform, sceneSettled, section]);
}

/** 폰이나 그 조상이 움직이는 중인가. 감속 끝부분은 프레임당 변화가 허용치보다 작아 rect만으로는 놓친다. */
function isBeingAnimated(frame: HTMLElement) {
  return (document.getAnimations?.() ?? []).some((animation) => {
    const effect = animation.effect;
    return animation.playState === "running"
      && effect instanceof KeyframeEffect
      && Boolean(effect.target?.contains(frame))
      && effect.getComputedTiming().endTime !== Infinity;
  });
}

function collectImageUrls(frame: HTMLElement) {
  const urls = new Set<string>();
  for (const image of frame.querySelectorAll("img")) if (image.currentSrc || image.src) urls.add(image.currentSrc || image.src);
  for (const element of frame.querySelectorAll<HTMLElement>("[style]")) {
    const url = /^url\((["']?)(.+)\1\)$/.exec(element.style.backgroundImage)?.[2];
    if (url) urls.add(url);
  }
  return [...urls];
}

async function decodeImage(url: string) {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return true;
  } catch {
    return false;
  }
}
