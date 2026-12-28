import type { ThemePlatform } from "@/lib/theme/types";

/**
 * 카카오톡 앱(Android·iOS)이 테마와 시스템 다크 모드에 상관없이 고정하는 배경색.
 * 양 플랫폼 실기기 44색 프로브로 확인했다. 테마가 바꿀 수 있는 것은 위에 놓이는 글자색뿐이다.
 */
/** 선택된 상단 칩(친구·전체·홈). 글자는 `main_background_color`. */
export const selectedChipBackground = "#191919";
/** 선택 안 된 상단 칩과 생일 친구의 `선물하기` 버튼. `선물하기` 글자는 `main_title_color`. */
export const fixedLightSurface = "#F5F5F5";

/** 선택 안 된 칩의 글자색. Android는 이름 색, iOS는 헤더 글자색(`main_header_foreground_color`)을 따른다. */
export function unselectedChipTextColor(platform: ThemePlatform, titleColor: string, headerForegroundColor: string) {
  return platform === "ios" ? headerForegroundColor : titleColor;
}
