"use client";

import { getResolvedColor, type SlotCandidateSelections, type SlotColors } from "@/components/project/projectModel";
import type { ImageColorPalette } from "@/lib/theme/colorPalette";
import { readableThemeForeground, themeColorContrast } from "@/lib/theme/color";
import { fixedLightSurface, selectedChipBackground } from "@/lib/theme/fixedSurfaces";
import { minimumIconContrast, minimumTextContrast } from "@/lib/theme/paletteRecommendation";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";

export type SlotContrastWarning = {
  ratio: number;
  minimumRatio: number;
  background: string;
  backgroundLabel: string;
  message: string;
  /** "대비 맞춤"이 넣을 색. 없으면 `background`에서 고르고, `null`이면 버튼을 숨긴다. */
  suggestedColor?: string | null;
  /** 로컬 점검에서의 등급. 없으면 `warn`. */
  severity?: "warn" | "info";
};

/** 어두운 목록 배경(#111214)과 #F5F5F5 양쪽에서 가장 고르게 읽히는 무채색. */
const balancedTitleGray = "#72777C";

export type ContrastContext = {
  platform: ThemePlatform;
  slots: ThemeAssetSlot[];
  colors: SlotColors;
  selections: SlotCandidateSelections;
  templateId: ThemeTemplateId;
  template: ThemeTemplate;
  imageColorPalette: ImageColorPalette | null;
  effectiveBackgrounds?: Partial<Record<ThemeResourceRole, string>>;
};

export function buildSlotContrastWarnings(context: ContrastContext) {
  return Object.fromEntries(
    context.slots.flatMap((slot) => {
      const warning = getSlotContrastWarning(slot, context);
      return warning ? [[slot.id, warning]] : [];
    }),
  ) as Record<string, SlotContrastWarning>;
}

export function getSlotContrastWarning(slot: ThemeAssetSlot, context: ContrastContext): SlotContrastWarning | null {
  if (slot.kind !== "color") return null;
  const foreground = getResolvedColor(slot, context.colors, context.selections, context.templateId, context.template, context.slots);
  if (!foreground || !foreground.startsWith("#")) return null;

  const warning = findContrastWarning(slot, foreground, context);
  return warning && hideUselessSuggestion(warning, foreground);
}

/** "대비 맞춤"이 같은 색을 다시 넣거나, 화면에 적힌 배경과의 대비를 올리지 못하면 버튼을 숨긴다. */
function hideUselessSuggestion(warning: SlotContrastWarning, current: string): SlotContrastWarning {
  if (warning.suggestedColor === null) return warning;
  const suggested = warning.suggestedColor ?? readableThemeForeground(warning.background, warning.minimumRatio);
  const improves = suggested.toLowerCase() !== current.toLowerCase()
    && themeColorContrast(suggested, warning.background) > themeColorContrast(current, warning.background);
  return improves ? warning : { ...warning, suggestedColor: null };
}

function findContrastWarning(slot: ThemeAssetSlot, foreground: string, context: ContrastContext): SlotContrastWarning | null {
  const warning = getSurfaceWarning(slot.role, foreground, context);

  // 카카오톡이 상단 칩·선물하기 배경을 고정하므로 테마 색끼리의 대비와 따로 확인한다.
  const lightSurfaceUse = getLightSurfaceUse(slot.role, context.platform);
  if (lightSurfaceUse) {
    const result = warning ?? getFixedSurfaceWarning(
      foreground,
      fixedLightSurface,
      `${platformLabels[context.platform]} ${lightSurfaceUse} 배경`,
      `카카오톡 ${platformLabels[context.platform]}가 ${lightSurfaceUse} 배경을 #F5F5F5로 고정해 글자가 안 보일 수 있어요.`,
    );
    return result && { ...result, suggestedColor: suggestFixedSurfaceTextColor(slot.role, foreground, context) };
  }
  if (slot.role === "main_background_color") {
    const result = getFixedSurfaceWarning(
      foreground,
      selectedChipBackground,
      `${platformLabels[context.platform]} 선택 칩 배경`,
      `참고: 카카오톡 ${platformLabels[context.platform]}가 선택 칩 배경을 #191919로 고정해, 배경색으로 그리는 칩 글자가 안 보일 수 있어요.`,
    );
    // 칩 글자 하나 때문에 테마 배경색 전체를 뒤집는 버튼은 두지 않는다.
    return result && { ...result, suggestedColor: null, severity: "info" };
  }
  return warning;
}

const platformLabels: Record<ThemePlatform, string> = { android: "Android", ios: "iOS" };

/** 이 색의 글자가 #F5F5F5 고정 배경에 놓이는 자리. 비선택 칩 글자색이 플랫폼마다 다르다. */
function getLightSurfaceUse(role: ThemeResourceRole, platform: ThemePlatform) {
  if (role === "main_title_color") return platform === "ios" ? "선물하기" : "비선택 칩·선물하기";
  if (role === "main_header_foreground_color" && platform === "ios") return "비선택 칩";
  return null;
}

function getFixedSurfaceWarning(foreground: string, background: string, backgroundLabel: string, message: string): SlotContrastWarning | null {
  const ratio = themeColorContrast(foreground, background);
  // 어두운 테마는 고정 배경과 목록 배경 양쪽에서 4.5:1을 낼 수 없어, 안 보이는 수준만 알린다.
  if (ratio >= minimumIconContrast) return null;
  return { ratio, minimumRatio: minimumIconContrast, background, backgroundLabel, message };
}

/** 메인 배경과 고정 칩 배경 양쪽을 만족하는 색. 지금보다 나아지지 않으면 `null`. */
function suggestFixedSurfaceTextColor(role: ThemeResourceRole, current: string, context: ContrastContext) {
  const mainBackground = getContrastBackground(role, context).color;
  const score = (color: string) => Math.min(themeColorContrast(color, mainBackground), themeColorContrast(color, fixedLightSurface));
  const readable = readableThemeForeground(mainBackground, minimumTextContrast);
  const best = score(readable) >= minimumIconContrast
    ? readable
    : [readable, balancedTitleGray, "#1F2937"].reduce((a, b) => (score(b) > score(a) ? b : a));
  if (score(best) >= minimumIconContrast) return score(best) > score(current) ? best : null;
  // 중간 밝기 배경은 양쪽을 만족하는 색이 없다. 잘 읽히던 메인 배경 대비를 깎지 않는다.
  return themeColorContrast(current, mainBackground) < minimumTextContrast
    && themeColorContrast(readable, mainBackground) > themeColorContrast(current, mainBackground) ? readable : null;
}

function getSurfaceWarning(role: ThemeResourceRole, foreground: string, context: ContrastContext): SlotContrastWarning | null {
  // 이 색이 놓이는 화면을 실기기에서 찾지 못해 비교할 배경이 없다. 추천 색은 글자색으로 다뤄야 하므로 `getMinimumContrastRatio`에는 남긴다.
  if (role === "tab_text_color") return null;
  const minimumRatio = getMinimumContrastRatio(role);
  if (!minimumRatio) return null;

  const backgroundInfo = getContrastBackground(role, context);
  if (!backgroundInfo) return null;

  const ratio = themeColorContrast(foreground, backgroundInfo.color);
  if (ratio >= minimumRatio) return null;

  return {
    ratio,
    minimumRatio,
    background: backgroundInfo.color,
    backgroundLabel: backgroundInfo.label,
    message: `${backgroundInfo.label}과의 대비가 낮습니다.`,
  };
}

/** 경고와 색 추천이 함께 쓰는 기준. 0이면 읽힘을 따지지 않는 색(바탕·테두리 등)이다. */
export function getMinimumContrastRatio(role: ThemeResourceRole) {
  if (
    [
      "main_header_foreground_color",
      "main_title_color",
      "main_title_pressed_color",
      "main_section_title_color",
      "chat_bubble_me_color",
      "chat_bubble_you_color",
      "chat_input_text_color",
      "chat_unread_count_color",
      "passcode_color",
    ].includes(role)
  ) return minimumTextContrast;

  if (
    [
      "main_description_color",
      "main_description_pressed_color",
      "tab_paragraph_color",
      "tab_paragraph_pressed_color",
      "main_feature_browse_tab_focused_color",
      "feature_primary_color",
      "tab_text_color",
      "direct_share_name_color",
      "direct_share_text_color",
      "notification_name_color",
      "notification_text_color",
      "chat_button_text_color",
      "chat_button_foreground_color",
      "chat_button_highlighted_foreground_color",
      "chat_send_icon_color",
      "chat_send_highlighted_icon_color",
      "chat_menu_icon_color",
      "passcode_keypad_color",
      "passcode_keypad_pressed_color",
      "passcode_pattern_line_color",
    ].includes(role)
  ) return minimumIconContrast;

  if (
    [
      "tab_light_banner_badge_background_color",
      "tab_banner_badge_background_color",
      "direct_share_button_color",
      "chat_send_button_color",
      "chat_send_highlighted_button_color",
    ].includes(role)
  ) return minimumIconContrast;

  return 0;
}

/** 이 색이 놓이는(버튼은 그 위에 놓이는) 상대 색. 경고와 색 추천이 함께 쓴다. */
export function getContrastBackground(role: ThemeResourceRole, context: ContrastContext) {
  if (["tab_light_banner_badge_background_color", "tab_banner_badge_background_color", "direct_share_button_color"].includes(role)) {
    return { color: "#FFFFFF", label: "흰색 텍스트" };
  }

  if (role === "main_header_foreground_color") {
    if (context.platform === "ios") {
      return { color: context.imageColorPalette?.top ?? getColor("main_background_color", context.template.defaults.mainBackground, context), label: "iOS 상단 배경" };
    }
    // Android 제목 영역에는 `main_header_color`가 아니라 메인 배경색이 깔린다(실기기 확인). 헤더 배경색은 칩 줄에만 쓰인다.
    // 배경 이미지가 있으면 그 상단이 비친다고 본다(이미지 테마는 실기기 미확인). 자동 글자색도 같은 기준이다.
    if (context.imageColorPalette) return { color: context.imageColorPalette.top, label: "배경 이미지 상단" };
    return { color: getColor("main_background_color", context.template.defaults.mainBackground, context), label: "메인 배경" };
  }

  if (role === "tab_text_color") return { color: getColor("tab_background", context.template.defaults.tabBackground, context), label: "탭바 배경" };
  if (role.startsWith("passcode_keypad_")) return { color: getColor("passcode_keypad_background_color", context.template.defaults.mainBackground, context), label: "키패드 배경" };
  if (role === "passcode_color" || role === "passcode_pattern_line_color") return { color: getColor("passcode_background_color", context.template.defaults.mainBackground, context), label: "잠금화면 배경" };
  if (role === "chat_send_button_color") return { color: getColor("chat_send_icon_color", context.template.defaults.mainTitle, context), label: "전송 아이콘" };
  if (role === "chat_send_icon_color") return { color: getColor("chat_send_button_color", context.template.defaults.chatSendButton, context), label: "전송 버튼 배경" };
  if (role === "chat_send_highlighted_button_color") return { color: getColor("chat_send_highlighted_icon_color", context.template.defaults.mainTitle, context), label: "강조 전송 아이콘" };
  if (role === "chat_send_highlighted_icon_color") return { color: getColor("chat_send_highlighted_button_color", context.template.defaults.chatSendButton, context), label: "강조 전송 버튼 배경" };
  if (role.startsWith("chat_") && role.includes("button")) return { color: getColor("chat_input_background_color", context.template.defaults.chatInputBackground, context), label: "입력창 배경" };
  if (role === "chat_input_text_color" || role === "chat_menu_icon_color") return { color: getColor("chat_input_background_color", context.template.defaults.chatInputBackground, context), label: "입력창 배경" };
  // 읽지 않음 숫자는 말풍선 바깥, 채팅방 배경 위에 그려진다. 연동을 끄고 직접 지정했을 때
  // 배경에 묻히면 여기서 경고가 뜬다.
  if (role === "chat_unread_count_color") return { color: getColor("chat_background_color", context.template.defaults.chatBackground, context), label: "채팅방 배경" };
  if (role === "chat_bubble_me_color") return { color: context.effectiveBackgrounds?.[role] ?? context.template.defaults.myBubble, label: "내 말풍선 표면" };
  if (role === "chat_bubble_you_color") return { color: context.effectiveBackgrounds?.[role] ?? context.template.defaults.friendBubble, label: "상대 말풍선 표면" };
  if (role === "direct_share_name_color" || role === "direct_share_text_color") return { color: getColor("direct_share_background_color", context.template.defaults.friendBubble, context), label: "전달 완료 배경" };
  if (role === "notification_name_color" || role === "notification_text_color") return { color: getColor("notification_background_color", context.template.defaults.friendBubble, context), label: "알림 배경" };
  if (role === "feature_primary_color") return { color: getColor("main_body_secondary_cell_color", context.template.defaults.mainBackground, context), label: "더보기 배경" };

  return { color: getColor("main_background_color", context.template.defaults.mainBackground, context), label: "메인 배경" };
}

function getColor(role: ThemeResourceRole, fallback: string, context: ContrastContext) {
  const slot = context.slots.find((candidate) => candidate.role === role);
  return getResolvedColor(slot, context.colors, context.selections, context.templateId, context.template, context.slots) ?? fallback;
}
