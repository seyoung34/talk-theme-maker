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

const stableTolerancePx = 0.5;
const stableFrames = 2;
/** 이 시간 안에 자리가 멈추지 않으면(드래그·연속 리사이즈) 측정을 그만둔다. */
const measureTimeoutMs = 3_000;

/**
 * 장면이 정해진 뒤 글꼴·이미지 디코드를 기다리고, 폰의 rect가 연속 두 프레임 멈추면 한 번 알린다.
 * 초안 적용과 뷰포트 확정은 호출부가 보장한다(그 전에는 프리뷰 자체가 마운트되지 않는다).
 */
export function usePreviewReady({ frameRef, section, platform, sceneSettled, onReady }: {
  frameRef: RefObject<HTMLElement | null>;
  section: ThemeSection;
  platform: ThemePlatform;
  sceneSettled: boolean;
  onReady?: (signal: PreviewReadySignal) => void;
}) {
  const sentRef = useRef(false);

  useEffect(() => {
    if (!onReady || !sceneSettled || sentRef.current) return;
    let active = true;
    let raf = 0;

    const measure = (failedImages: number) => {
      const startedAt = performance.now();
      let previous: DOMRect | undefined;
      let stable = 0;
      const tick = () => {
        const frame = frameRef.current;
        if (!active || !frame) return;
        const rect = frame.getBoundingClientRect();
        const still = previous && rect.width > 0 && rect.height > 0 && !isBeingAnimated(frame)
          && (["left", "top", "width", "height"] as const).every((key) => Math.abs(rect[key] - previous![key]) <= stableTolerancePx);
        stable = still ? stable + 1 : 0;
        previous = rect;
        if (stable >= stableFrames) {
          sentRef.current = true;
          onReady({ section, platform, frame, rect, failedImages });
          return;
        }
        if (performance.now() - startedAt < measureTimeoutMs) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };

    void (async () => {
      await document.fonts?.ready;
      const frame = frameRef.current;
      if (!active || !frame) return;
      const results = await Promise.all(collectImageUrls(frame).map(decodeImage));
      if (active) measure(results.filter((decoded) => !decoded).length);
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
