"use client";

import { useCallback, useEffect, useRef, type UIEvent } from "react";

const SCROLLBAR_IDLE_MS = 850;

export function useScrollbarActivity() {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return useCallback((event: UIEvent<HTMLElement>) => {
    const element = event.currentTarget;
    if (timerRef.current) clearTimeout(timerRef.current);
    element.classList.add("tt-scrollbar-visible");
    timerRef.current = setTimeout(() => {
      element.classList.remove("tt-scrollbar-visible");
      timerRef.current = null;
    }, SCROLLBAR_IDLE_MS);
  }, []);
}
