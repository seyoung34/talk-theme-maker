import { ensureThemeColorContrast, readableThemeForegroundOn, mixThemeColors, mutedThemeForeground, readableThemeForeground, withThemeColorAlpha } from "./color";

export type ThemeMode = "light" | "dark";
export const darkThemeSurface = "#181A20";

export type DarkColorSurfaces = {
  main: string;
  /** 칩 줄 색(`main_header_color`). 맨 위 제목 글자는 여기가 아니라 `top`에 놓인다. */
  header: string;
  /** 맨 위 제목 영역에 실제로 보이는 색. 배경 이미지 상단이고, 이미지가 없으면 메인 배경이다. */
  top: string;
  tab: string; chat: string; input: string; passcode: string; accent: string;
  meBubble?: string; youBubble?: string;
  /** AI가 고른 글자 색조. 바탕에서 읽히는 만큼만 반영한다. */
  ink?: string;
};

/** Shared fallback policy. Values are materialized in the same draft used by preview and export. */
export function darkRoleColor(role: string, s: DarkColorSurfaces): string {
  const accent = ensureThemeColorContrast(s.accent, s.main, 3);
  const send = ensureThemeColorContrast(s.accent, s.input, 3);
  const text = (surface: string) => s.ink ? readableThemeForegroundOn([surface], s.ink) : readableThemeForeground(surface);
  const secondary = mixThemeColors(s.main, readableThemeForeground(s.main), 0.06);
  switch (role) {
    case "main_background_color": return s.main;
    case "main_header_color": return s.header;
    case "tab_background": return s.tab;
    case "chat_background_color": return s.chat;
    case "chat_input_background_color": return s.input;
    case "passcode_background_color": return s.passcode;
    case "main_header_foreground_color": return text(s.top);
    case "tab_text_color": return text(s.tab);
    case "main_description_color": case "main_description_pressed_color":
    case "tab_paragraph_color": case "tab_paragraph_pressed_color": return mutedThemeForeground(s.main, 3, text(s.main));
    case "main_body_cell_color": return withThemeColorAlpha(s.main, 0);
    case "main_body_cell_border_color": return withThemeColorAlpha(readableThemeForeground(s.main), 0.18);
    case "main_body_cell_pressed_color": return readableThemeForeground(s.main);
    case "main_selected_background_alpha": return "0.05";
    case "main_body_cell_border_alpha": return "0.18";
    case "main_body_secondary_cell_color": return secondary;
    // 강조색 글자는 메인보다 6% 띄운 더보기 배경에 놓인다. 흰 글자를 얹는 배지·버튼은 더 밝히지 않는다.
    case "feature_primary_color": case "feature_primary_pressed_color": return ensureThemeColorContrast(accent, secondary, 3);
    case "direct_share_button_color": case "tab_light_banner_badge_background_color":
    case "tab_banner_badge_background_color": return accent;
    case "main_feature_browse_tab_color": case "direct_share_background_color":
    case "notification_background_color": case "notification_background_pressed_color":
    case "bottom_banner_background_color": return mixThemeColors(s.main, accent, 0.13);
    case "chat_input_text_color": case "chat_button_text_color":
    case "chat_button_foreground_color": case "chat_button_highlighted_foreground_color":
    case "chat_menu_icon_color": return text(s.input);
    case "chat_menu_button_color": case "chat_button_background_color": return withThemeColorAlpha(readableThemeForeground(s.input), 0.08);
    case "chat_send_button_color": case "chat_send_highlighted_button_color": return send;
    case "chat_send_icon_color": case "chat_send_highlighted_icon_color": return readableThemeForeground(send);
    case "chat_unread_count_color": return ensureThemeColorContrast(accent, s.chat, 4.5);
    // Default bubble artwork is light; composed artwork supplies its own measured surface later.
    case "chat_bubble_me_color": case "chat_bubble_me_selected_color": return readableThemeForeground(s.meBubble ?? "#E4E6E9");
    case "chat_bubble_you_color": case "chat_bubble_you_selected_color": return readableThemeForeground(s.youBubble ?? "#FFFFFF");
    case "passcode_keypad_background_color": return mixThemeColors(s.passcode, readableThemeForeground(s.passcode), 0.06);
    case "passcode_keypad_pressed_background_color": return mixThemeColors(s.passcode, readableThemeForeground(s.passcode), 0.15);
    case "passcode_color": case "passcode_keypad_color": case "passcode_keypad_pressed_color":
    case "passcode_pattern_line_color": return text(s.passcode);
    default: return text(s.main);
  }
}
