export type MobileSheetSnap = "collapsed" | "half" | "full";

// 핸들 + 섹션 탭 + 하단 여백 + 상단 테두리. 프리뷰와 준비 화면(`EditorSkeleton`)도 이 높이를 공유한다.
export const collapsedHeightPx = 44 + 52 + 12 + 1;

export const mobileSheetHeight: Record<MobileSheetSnap, string> = {
  collapsed: `calc(${collapsedHeightPx - 12}px + max(12px, env(safe-area-inset-bottom)))`,
  half: "calc(var(--tt-dvh) * 0.5)",
  full: "calc(var(--tt-dvh) * 0.88)",
};
