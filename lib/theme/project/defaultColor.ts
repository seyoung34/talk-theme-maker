import { type ThemeAssetSlot, type ThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";

export function getDefaultColor(slot: ThemeAssetSlot, templateId: ThemeTemplateId, template: ThemeTemplate) {
  if (slot.defaultColor?.[templateId]) return slot.defaultColor[templateId];

  switch (slot.role) {
    case "chat_background_color":
      return template.defaults.chatBackground;
    case "chat_bubble_me_color":
      return template.defaults.mainTitle;
    case "chat_bubble_you_color":
      return template.defaults.mainTitle;
    case "chat_unread_count_color":
      return template.accent;
    case "main_header_color":
      return template.defaults.mainHeader;
    case "main_background_color":
      return template.defaults.mainBackground;
    case "main_header_foreground_color":
      return template.defaults.mainTitle;
    case "main_title_color":
      return template.defaults.mainTitle;
    case "main_title_pressed_color":
      return template.defaults.mainTitle;
    case "main_description_color":
      return template.defaults.mainBody;
    case "main_description_pressed_color":
      return template.defaults.mainBody;
    case "main_body_color":
      return template.defaults.mainBody;
    case "main_paragraph_pressed_color":
      return template.defaults.mainBody;
    case "tab_paragraph_color":
      return template.defaults.mainBody;
    case "tab_paragraph_pressed_color":
      return template.defaults.mainBody;
    case "main_body_cell_color":
      return withAlpha(template.defaults.mainBackground, "00");
    case "main_body_cell_pressed_color":
      return "#99E4E6E9";
    case "main_body_cell_border_color":
      return "#33111111";
    case "main_body_cell_border_alpha":
      return "0.18";
    case "main_selected_background_alpha":
      return "0.05";
    case "main_section_title_color":
      return template.defaults.mainTitle;
    case "main_feature_browse_tab_color":
      return template.defaults.tabBackground;
    case "main_feature_browse_tab_focused_color":
      return template.defaults.mainTitle;
    case "feature_primary_color":
    case "feature_primary_pressed_color":
      return template.accent;
    case "main_body_secondary_cell_color":
      return "#FFFFFF";
    case "tab_background":
      return template.defaults.tabBackground;
    case "tab_text_color":
      return template.defaults.mainBody;
    case "tab_light_banner_badge_background_color":
    case "tab_banner_badge_background_color":
      return template.accent;
    case "chat_input_background_color":
      return template.defaults.chatInputBackground;
    case "chat_button_text_color":
      return template.defaults.mainTitle;
    case "chat_button_foreground_color":
      return template.defaults.mainBody;
    case "chat_button_highlighted_foreground_color":
      return template.defaults.mainTitle;
    case "chat_button_background_color":
      return "#0FFFFFFF";
    case "chat_send_button_color":
      return template.defaults.chatSendButton;
    case "chat_send_highlighted_button_color":
      return template.accent;
    case "chat_input_text_color":
      return template.defaults.mainTitle;
    case "chat_send_icon_color":
      return template.defaults.mainTitle;
    case "chat_send_highlighted_icon_color":
      return template.defaults.mainTitle;
    case "chat_menu_icon_color":
      return template.defaults.mainBody;
    case "chat_menu_button_color":
      return withAlpha(template.defaults.mainBody, "14");
    case "direct_share_text_color":
    case "notification_text_color":
      return template.defaults.mainTitle;
    case "direct_share_button_color":
      return template.accent;
    case "direct_share_background_color":
      return lighten(template.defaults.mainBackground, 0.04);
    case "notification_background_color":
      return template.defaults.friendBubble;
    case "notification_background_pressed_color":
      return lighten(template.defaults.friendBubble, -0.04);
    // 잠금화면은 템플릿 defaults에 대응하는 항목이 없어 여기서 직접 든다.
    // 매니페스트의 `defaultColor.basic`과 같은 무채색 계열을 유지한다.
    case "passcode_background_color":
      return "#ECEDEF";
    case "passcode_color":
      return "#111111";
    case "passcode_keypad_color":
      return "#111111";
    case "passcode_keypad_pressed_color":
      return "#8A8F96";
    case "passcode_keypad_background_color":
      return "#FFFFFF";
    case "passcode_keypad_pressed_background_color":
      return "#99E4E6E9";
    case "passcode_pattern_line_color":
      return "#5C6066";
    default:
      return "#ffffff";
  }
}

function withAlpha(color: string, alpha: string) {
  const value = color.replace("#", "");
  const rgb = value.length === 8 ? value.slice(2) : value.length === 3 ? value.split("").map((character) => `${character}${character}`).join("") : value;
  return `#${alpha}${rgb.slice(-6)}`;
}

function lighten(color: string, amount: number) {
  const value = color.replace("#", "");
  const rgb = value.length === 8 ? value.slice(2) : value;
  const channels = [0, 2, 4].map((index) => Number.parseInt(rgb.slice(index, index + 2), 16));
  const adjusted = channels.map((channel) => Math.max(0, Math.min(255, Math.round(channel + (amount >= 0 ? 255 - channel : channel) * Math.abs(amount)))));
  return `#${adjusted.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
