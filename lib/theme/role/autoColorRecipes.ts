import type { CanonicalRole } from "@/lib/theme/role/registry";
import type { ThemeAutoColorRecipe } from "@/lib/theme/templates";

/** Shared authoring recipes. Platform manifests describe packaging, not color policy. */
export const roleAutoColorRecipes = {
  main_header_color: "header-top",
  main_title_color: "foreground-background",
  tab_paragraph_color: "foreground-muted",
  main_background_color: "background-average",
  main_header_foreground_color: "foreground-header",
  main_description_color: "foreground-muted",
  main_section_title_color: "foreground-background",
  main_body_cell_color: "cell-transparent",
  main_body_cell_border_color: "cell-border",
  feature_primary_color: "accent",
  main_feature_browse_tab_color: "accent-surface",
  main_body_secondary_cell_color: "surface-background",
  direct_share_text_color: "foreground-background",
  direct_share_button_color: "accent",
  direct_share_background_color: "accent-surface",
  notification_text_color: "foreground-background",
  notification_background_color: "accent-surface",
  notification_background_pressed_color: "accent-surface-pressed",
  tab_background: "tab-bottom",
  tab_light_banner_badge_background_color: "accent",
  tab_banner_badge_background_color: "accent-pressed",
  chat_background_color: "chat-background-average",
  chat_bubble_me_color: "bubble-me-text",
  chat_bubble_you_color: "bubble-you-text",
  chat_input_background_color: "chat-background-bottom",
  passcode_background_color: "passcode-background-average",
  tab_text_color: "foreground-header",
} as const satisfies Partial<Record<CanonicalRole, ThemeAutoColorRecipe>>;
