import { getDefaultSelectedCandidate } from "@/lib/theme/project/candidates";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * 지정색이 있는 자동색 슬롯의 선택값(`<slot>:base`).
 * 선택값이 없으면 `normalizeLegacyColorOverrides`가 옛 저장본으로 보고 자동 연동을 켜, 편집기가 지정색을 덮어쓴다.
 */
export function colorCandidateSelections(platform: ThemePlatform, colors: Record<string, string | undefined>) {
  const template = getThemeTemplate("basic");
  return Object.fromEntries(
    getThemeSlots(platform)
      .filter((slot) => slot.autoColorRecipe && colors[slot.id])
      .map((slot) => [slot.id, getDefaultSelectedCandidate(slot, "basic", template)!.id]),
  );
}
