"use client";

import { useEffect, useState } from "react";

const editableSelector = 'textarea, select, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="range"]):not([type="file"]):not([type="color"])';
/** 주소창·시스템 바가 접히는 정도로는 닿지 않고, 화면 키보드라면 넘는 높이. */
const keyboardMinHeightPx = 150;

/**
 * 화면 키보드가 열려 있는지.
 *
 * Android WebView는 키보드가 열리면 창 자체를 줄이므로 창과 visualViewport를 비교해서는 알 수 없다.
 * 같은 폭에서 가장 컸던 높이와 비교하고, 입력 중일 때만 키보드로 본다.
 */
export function useKeyboardOpen(enabled = true): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let width = window.innerWidth;
    let fullHeight = 0;
    const update = () => {
      const height = window.visualViewport?.height ?? window.innerHeight;
      if (window.innerWidth !== width) { width = window.innerWidth; fullHeight = 0; }
      fullHeight = Math.max(fullHeight, height);
      setOpen(Boolean(document.activeElement?.matches(editableSelector)) && fullHeight - height > keyboardMinHeightPx);
    };
    update();
    window.visualViewport?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    return () => {
      window.visualViewport?.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
      setOpen(false);
    };
  }, [enabled]);
  return open;
}
