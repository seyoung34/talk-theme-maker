"use client";

import dynamic from "next/dynamic";

/**
 * 말풍선 편집기는 무겁고 말풍선 슬롯을 고른 뒤에만 쓰이므로 데스크톱·모바일 패널이 같은 지연 로딩 래퍼를 쓴다.
 */
export const LazyMobileBubbleEditor = dynamic(
  () => import("@/components/editor/MobileBubbleEditor").then((module) => module.MobileBubbleEditor),
  { ssr: false, loading: () => null },
);
