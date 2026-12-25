"use client";

import { useEffect, useRef } from "react";
import { pushBackHandler } from "@/lib/runtime/appBack";

/** `active`인 동안 Android 뒤로가기를 가로챈다. 나중에 열린 것이 먼저 불린다. */
export function useAppBack(active: boolean, handler: () => void) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => (active ? pushBackHandler(() => latest.current()) : undefined), [active]);
}
