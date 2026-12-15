"use client";

import { useCallback, useEffect, useRef } from "react";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import type { ThemeAssetSlot } from "@/lib/theme/templates";

/**
 * 편집 상호작용 GA 이벤트.
 *
 * 색 피커 드래그·말풍선 핸들 이동처럼 연속으로 들어오는 변경은 500ms 뒤 마지막 한 번만 보낸다.
 * 첫 가치 도달(`first_value_reached`)은 세션당 한 번만 보낸다.
 */
export function useInteractionAnalytics() {
  const timerRef = useRef<number | null>(null);
  const firstValueReachedRef = useRef(false);

  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  }, []);

  const scheduleInteractionEvent = useCallback((name: "color_changed" | "bubble_edit_completed", slot: ThemeAssetSlot, extra: Record<string, string> = {}) => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      trackAnalyticsEvent(name, { slot_role: slot.role, section: slot.section, ...extra });
      timerRef.current = null;
    }, 500);
  }, []);

  const trackFirstValueReached = useCallback((action: "upload" | "candidate" | "color") => {
    if (firstValueReachedRef.current) return;
    firstValueReachedRef.current = true;
    trackAnalyticsEvent("first_value_reached", { action });
  }, []);

  return { scheduleInteractionEvent, trackFirstValueReached };
}
