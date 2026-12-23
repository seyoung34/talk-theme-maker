"use client";

import { Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useState } from "react";
import { detectDeviceType } from "@/lib/browser/inAppBrowser";

/**
 * 모바일 편집 화면의 전체화면 토글.
 *
 * Fullscreen API가 있는 모바일 브라우저(Android Chrome 등)에서만 그린다. iPhone Safari는 API가 없고,
 * 데스크톱은 창을 좁혀 모바일 레이아웃이 되더라도 필요 없어 UA로 거른다.
 * 상태는 `fullscreenchange`에서만 읽는다 — 뒤로가기·스와이프로 풀려도 아이콘이 따라간다.
 */
export function MobileFullscreenButton({ className, tabIndex }: { className: string; tabIndex?: number }) {
  const [supported, setSupported] = useState(false);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!document.fullscreenEnabled || typeof document.documentElement.requestFullscreen !== "function") return;
    if (detectDeviceType(navigator.userAgent) !== "mobile") return;
    const sync = () => setActive(Boolean(document.fullscreenElement));
    sync();
    setSupported(true);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  if (!supported) return null;

  const toggle = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      // 브라우저가 거절하면 지금 화면을 그대로 둔다.
    }
  };
  const Icon = active ? Minimize2 : Maximize2;

  return (
    <button type="button" onClick={() => void toggle()} tabIndex={tabIndex} aria-label={active ? "전체화면 종료" : "전체화면으로 보기"} className={className}>
      <Icon size={18} aria-hidden="true" />
    </button>
  );
}

/** 편집기를 벗어날 때 전체화면을 푼다. 다른 화면에는 종료 버튼이 없다. */
export function useExitFullscreenOnLeave() {
  useEffect(() => () => {
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
  }, []);
}
