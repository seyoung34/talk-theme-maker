import type { ThemeAssetSlot } from "@/lib/theme/templates";

type Summary = { linked: number; total: number };

export const autoColorCopy = {
  title: "배경에 맞춰 자동 조정",
  on: "자동",
  off: "직접",
  tone: "테마 톤에 맞춤",
  offDescription: "지금은 직접 고른 색이에요. 배경에 맞춘 색은 이거예요",
  allOn: "모두 자동으로 맞춰지는 중",
  tooltip: "주변 화면에 어울리도록 색을 자동으로 맞춰요. 직접 색을 고르면 직접 모드로 바뀌어요.",
  singleTooltip: "이 색만 자동으로 맞춰요. 다른 색은 바뀌지 않아요.",
  allTooltip: "직접 고른 색 중 자동 조정이 가능한 곳을 모두 맞춰요. 이미 자동으로 맞춰지는 색은 그대로예요.",
} as const;

export function autoColorTitle(baseLabel?: string) {
  return baseLabel ? `${baseLabel}에 맞춰 자동 조정` : autoColorCopy.title;
}

export function autoColorDescription(linked: boolean, slot: ThemeAssetSlot, baseLabel?: string, isTone = false) {
  const source = baseLabel ?? (slot.autoColorRecipe === "bubble-me-text" ? "내 말풍선 이미지" : slot.autoColorRecipe === "bubble-you-text" ? "상대 말풍선 이미지" : "배경");
  return linked ? (source === "배경" ? "배경이 바뀌면 이 색도 알아서 바뀌어요." : `${source}에 변화가 생기면 이 색도 알아서 바뀌어요.`) : `지금은 ${isTone ? "테마 톤에 맞춘" : "직접 고른"} 색이에요. ${source}에 맞춘 색은 이거예요`;
}

export function autoColorSingleLabel(linked: boolean, mobile = false) {
  return linked ? (mobile ? "자동 맞춤 중" : "자동으로 맞춰지는 중") : (mobile ? "이 색 자동으로 맞추기" : "이 색만 자동으로 맞추기");
}

export function countUnlinked(summary: Summary) { return Math.max(0, summary.total - summary.linked); }
export function autoColorAllLabel(summary: Summary, mobile = false) {
  const count = countUnlinked(summary);
  return count ? (mobile ? `끊긴 ${count}곳 모두 맞추기` : `끊긴 ${count}곳 모두 자동으로 맞추기`) : autoColorCopy.allOn;
}
export function autoColorSummaryText(summary: Summary) {
  const count = countUnlinked(summary);
  return count ? `자동 맞춤 ${summary.linked}/${summary.total}곳 · 나머지 ${count}곳은 고정한 색` : autoColorCopy.allOn;
}
