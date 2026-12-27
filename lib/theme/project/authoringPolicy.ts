import type { ThemeAssetSlot } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeSection, ThemeSlotGroup } from "@/lib/theme/types";

// Both platforms author the same role. Android launcher layers are export targets.
const themeIconSourceRoleByPlatform = {
  android: "theme_icon",
  ios: "theme_icon",
} as const;

export function getThemeIconSourceRole(platform: ThemePlatform) {
  return themeIconSourceRoleByPlatform[platform];
}

/**
 * 저장·preview·export가 사용하는 canonical slot 전체와, 기본 편집기에 보여 줄 source slot을 분리한다.
 * `editorVisibility: hidden` 슬롯은 audience와 무관하게 기본 편집 흐름에서 숨긴다.
 */
export function getAuthoringSlots(
  slots: ThemeAssetSlot[],
  platform: ThemePlatform,
) {
  return slots.filter((slot) => (
    slot.platform === platform
    && slot.editorVisibility !== "hidden"
  ));
}

/**
 * 시스템 템플릿을 유지보수할 때만 필요한 원본/호환 슬롯이다.
 * 일반 편집 슬롯과 섞지 않고 관리자 화면의 별도 "고급 호환 에셋" 영역에서만 노출한다.
 */
export function getAdminCompatibilitySlots(slots: ThemeAssetSlot[], platform: ThemePlatform) {
  return slots.filter((slot) => slot.platform === platform && slot.editorVisibility === "hidden");
}

export function getCommonResourceGroups(
  slots: ThemeAssetSlot[],
  platform: ThemePlatform,
  section: ThemeSection = "common",
) {
  const groups = new Set(
    getAuthoringSlots(slots, platform)
      .filter((slot) => slot.section === section || slot.visibleInSections?.includes(section))
      .map((slot) => slot.group),
  );
  return (["profiles", "icon", "launcher"] as ThemeSlotGroup[]).filter((group) => groups.has(group));
}

export function getDerivedAssetSourceRole(targetRole: ThemeAssetSlot["role"], platform: ThemePlatform) {
  if (platform === "android" && ["launcher_background", "launcher_icon", "launcher_round", "launcher_foreground"].includes(targetRole)) {
    return getThemeIconSourceRole(platform);
  }
  return undefined;
}

// 호출부가 role visibility 구현을 직접 알지 않도록 얇은 facade를 둔다.
export function getAuthoringPolicy(platform: ThemePlatform) {
  return {
    platform,
    getSlots: (slots: ThemeAssetSlot[]) => getAuthoringSlots(slots, platform),
    getAdminCompatibilitySlots: (slots: ThemeAssetSlot[]) => getAdminCompatibilitySlots(slots, platform),
  };
}
