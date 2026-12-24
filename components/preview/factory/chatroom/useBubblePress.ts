"use client";

import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";

export const longPressDelayMs = 480;
export const longPressMoveTolerance = 10;

/**
 * 말풍선 히트 영역의 클릭·우클릭·길게 누르기를 가른다.
 * 클릭은 그대로 `onClick`, 우클릭과 길게 누르기는 `onEdit`. `messageIndex`가 null이면 클릭만 받는다.
 */
export function useBubblePress(onEdit: (messageIndex: number) => void) {
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  // 길게 누르기가 발동한 뒤 손을 떼며 따라오는 click은 버린다.
  const fired = useRef(false);

  const cancel = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => cancel, []);

  const open = (messageIndex: number) => {
    cancel();
    fired.current = true;
    onEdit(messageIndex);
  };

  return (messageIndex: number | null, onClick: () => void) => ({
    onPointerDown: (event: PointerEvent) => {
      cancel();
      fired.current = false;
      if (messageIndex === null || event.button !== 0 || event.isPrimary === false) return;
      press.current = { x: event.clientX, y: event.clientY, timer: setTimeout(() => open(messageIndex), longPressDelayMs) };
    },
    onPointerMove: (event: PointerEvent) => {
      const start = press.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) >= longPressMoveTolerance) cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    // 터치 스크롤이 시작되면 브라우저가 pointercancel을 보낸다.
    onPointerCancel: cancel,
    onContextMenu: (event: MouseEvent) => {
      if (messageIndex === null) return;
      event.preventDefault();
      open(messageIndex);
    },
    onClick: (event: MouseEvent) => {
      // detail 0은 키보드 클릭이라 길게 누르기의 후속 click이 아니다.
      if (fired.current && event.detail !== 0) {
        fired.current = false;
        return;
      }
      onClick();
    },
  });
}
