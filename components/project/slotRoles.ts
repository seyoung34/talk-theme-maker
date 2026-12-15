import type { ThemeResourceRole } from "@/lib/theme/types";

/**
 * 슬롯 role 문자열 규칙의 단일 정의.
 *
 * 말풍선·탭 아이콘·배경·스플래시 분기가 여러 컴포넌트에 role 배열과 정규식으로 흩어져 있었다.
 * 규칙이 바뀌면 이 파일과 `slotCapabilities.ts`만 고친다.
 */

/** 이미지를 바꾸면 색상 자동 맞춤 안내를 띄우는 배경 이미지 role. 후보 배치(wallpaper)도 같은 집합이다. */
export const WALLPAPER_ROLES: ReadonlySet<string> = new Set(["main_background", "chat_background", "passcode_background"]);

/** 이미지 슬롯과 대체 색상 슬롯이 짝을 이루는 배경 이미지 role. 탭 배경은 알림·와이드 배치 대상이 아니다. */
export const BACKGROUND_PAIR_IMAGE_ROLES: ReadonlySet<string> = new Set([...WALLPAPER_ROLES, "tab_background_image"]);

const bubbleImageRolePattern = /^bubble_(me|you)_[12]$/;

export function isWallpaperRole(role: ThemeResourceRole | string) {
  return WALLPAPER_ROLES.has(role);
}

/** 배경 이미지를 바꿨을 때 "색을 배경에 맞출지" 안내를 띄울 role인가. */
export function isBackgroundNoticeRole(role: ThemeResourceRole | string) {
  return WALLPAPER_ROLES.has(role);
}

/** 편집 가능한 네 말풍선 이미지 슬롯(`bubble_me_1/2`, `bubble_you_1/2`). `_selected` 파생 슬롯은 아니다. */
export function isBubbleImageRole(role: ThemeResourceRole | string) {
  return bubbleImageRolePattern.test(role);
}

/** `bubble_*` 계열 전체(`_selected` 파생 슬롯 포함). 연동 문구처럼 파생까지 같은 취급을 할 때 쓴다. */
export function isBubbleFamilyRole(role: ThemeResourceRole | string) {
  return role.startsWith("bubble_");
}

export function isTabIconRole(role: ThemeResourceRole | string) {
  return role.startsWith("tab_icon_");
}

export function isTabIconFocusedRole(role: ThemeResourceRole | string) {
  return isTabIconRole(role) && role.endsWith("_focused");
}

export function bubbleVariantFromRole(role: ThemeResourceRole | string): "first" | "group" | null {
  if (role === "bubble_me_1" || role === "bubble_you_1") return "first";
  if (role === "bubble_me_2" || role === "bubble_you_2") return "group";
  return null;
}

/** Android 스플래시를 배경으로 합성해 만들 수 있는 슬롯인가. */
export function isSplashComposeSlot(slot: { platform: string; role: ThemeResourceRole | string }) {
  return slot.platform === "android" && (slot.role === "splash" || slot.role === "splash_landscape");
}
