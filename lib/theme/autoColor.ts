import type { ImageColorPalette } from "@/lib/theme/colorPalette";
import { adjustThemeColor, ensureThemeColorContrast, ensureThemeHueContrast, mixThemeColors, mutedThemeForeground, parseThemeColor, readableThemeForeground, readableThemeForegroundOn, themeColorContrast, themeColorRgbHex, withThemeColorAlpha } from "@/lib/theme/color";
import type { ThemeColorSeeds } from "@/lib/theme/colorSeeds";
import type { ThemeAssetSlot, ThemeAutoColorRecipe } from "@/lib/theme/templates";

import { darkRoleColor, darkThemeSurface, type ThemeMode } from "./themeMode";

export const autoMainPaletteCandidateId = "auto-color:main-palette-v2";
/**
 * "추천 색"으로 테마 전체 톤을 맞출 때 함께 바뀐 슬롯의 표시. 값은 `colors`에 고정돼 있어 자동 맞춤이 덮어쓰지 않고,
 * 사용자가 직접 고른 색과는 구분되므로 다른 톤을 고르면 다시 따라 바뀐다.
 */
export const autoToneCandidateId = "auto-color:tone-v1";
export const legacyAutoMainSurfaceCandidateId = "auto-color:main-surface";

export type MainPaletteContext = {
  themeMode?: ThemeMode;
  /** Explicit, unlinked colors are inputs to dependent fallback roles. */
  fixedColors?: Partial<Record<string, string>>;
  imageActive: boolean;
  palette: ImageColorPalette | null;
  currentBackground: string;
  backgroundIsAuto: boolean;
  templateAccent: string;
  /**
   * 채팅방 배경은 메인 배경과 **다른 이미지**를 쓴다.
   *
   * 메인 팔레트로 대신하면 채팅방 위에 그려지는 것들(읽지 않음 숫자, 말풍선 글자 대비)이
   * 엉뚱한 밝기를 기준으로 계산된다. 그래서 seed를 따로 받는다.
   */
  chatImageActive: boolean;
  chatPalette: ImageColorPalette | null;
  currentChatBackground: string;
  /**
   * 잠금화면은 자체 배경 이미지가 있으면 그 평균색을 쓰고, 없으면 메인 배경(이미지 or 수동 색)을
   * 그대로 따라간다 — 잠금화면 이미지를 따로 준비 안 하는 경우가 많아서다.
   */
  passcodeImageActive: boolean;
  passcodePalette: ImageColorPalette | null;
  /** 사용자가 정해 자동이 아닌 잠금화면 색. 안내 문구와 숫자는 이 바탕에서 읽혀야 한다. 자동·연동이면 없다. */
  passcodeFixed?: { background?: string; keypadBackground?: string; text?: string };
  /** AI 결과가 준 배색 재료. 없으면 이미지와 템플릿만 본다. */
  seeds?: ThemeColorSeeds;
};

/**
 * 안내 문구는 잠금화면 이미지(없으면 배경색) 위에서, 숫자는 단색 키패드 위에서 읽히게 한다.
 * 문구 색을 직접 고르면 숫자도 그 색을 따라간다. 키패드에서 읽히지 않으면 읽힐 때까지 그 색을 어둡거나 밝게 한 값을 쓴다.
 */
function passcodeForegrounds(background: string, area: ImageColorPalette["passcodeText"], { passcodeFixed: fixed = {}, seeds }: MainPaletteContext) {
  const surface = fixed.background ?? background;
  const keypad = fixed.keypadBackground ?? surface;
  const keypadSurface = mixThemeColors(surface, keypad, parseThemeColor(keypad)?.alpha ?? 1);
  return {
    text: readableThemeForegroundOn(area ? [area.average, area.dark, area.light] : [surface], seeds?.ink),
    keypad: readableThemeForegroundOn([keypadSurface], fixed.text ?? seeds?.ink),
  };
}

const inkMutedAmounts = Array.from({ length: 35 }, (_, index) => (65 + index) / 100);

/**
 * ink 글자색의 보조 글자색. ink 글자색은 기본 글자색보다 옅어서 같은 비율로 섞으면 흐려지므로 ink가 없을 때의 대비를
 * 목표로 삼되, 이름과 구분되도록 제목 대비의 75%를 넘기지 않는다(3:1 이상).
 */
function inkMutedForeground(background: string, foreground: string) {
  const target = Math.min(themeColorContrast(mutedThemeForeground(background), background), Math.max(3, themeColorContrast(foreground, background) * 0.75));
  return mutedThemeForeground(background, target, foreground, inkMutedAmounts);
}

export function buildMainPaletteRecommendations(slots: ThemeAssetSlot[], context: MainPaletteContext) {
  const imagePalette = context.imageActive ? context.palette : null;
  const currentBackground = themeColorRgbHex(context.currentBackground, context.themeMode === "dark" ? darkThemeSurface : "#F5F6F7");
  const backgroundRecommendation = imagePalette?.average ?? currentBackground;
  const background = context.backgroundIsAuto ? backgroundRecommendation : currentBackground;
  const header = imagePalette?.top ?? background;
  const secondary = background;
  const tab = imagePalette?.bottom ?? background;
  const { seeds } = context;
  // AI가 고른 강조색이 있으면 이미지에서 다시 뽑지 않는다. 다시 뽑으면 배경과 비슷한 회색이 된다.
  const accentSeed = seeds?.accent ? ensureThemeHueContrast(seeds.accent, secondary, 3) : imagePalette?.accent ?? context.templateAccent;
  const accent = ensureThemeColorContrast(accentSeed, secondary, 3);
  const text = (surface: string) => seeds?.ink ? readableThemeForegroundOn([surface], seeds.ink) : readableThemeForeground(surface);
  const foreground = text(background);
  const muted = seeds?.ink ? inkMutedForeground(background, foreground) : mutedThemeForeground(background, 3, foreground);
  const headerForeground = text(header);
  const accentSurface = mixThemeColors(secondary, accent, 0.13);

  const chatImagePalette = context.chatImageActive ? context.chatPalette : null;
  const chatBackground = chatImagePalette?.average ?? themeColorRgbHex(context.currentChatBackground, currentBackground);
  const chatInputBackground = chatImagePalette?.bottom ?? chatBackground;

  // 메인 배경과 달리 "현재 값 유지"가 아니라 **메인 배경을 계속 따라간다** — 잠금화면 이미지를
  // 준비하지 않은 사용자가 배경을 나중에 바꿔도 잠금화면이 함께 갱신되게 하기 위해서다.
  const passcodeImagePalette = context.passcodeImageActive ? context.passcodePalette : null;
  // AI가 정한 잠금 바탕은 메인 배경도 자동일 때만 쓴다. 배경색을 직접 고르면 그 색을 따라가고, 배경 이미지를 바꾸면 시드가 비워진다(`draftCommands`).
  const passcodeBackground = passcodeImagePalette?.average ?? (context.backgroundIsAuto ? seeds?.lockSurface : undefined) ?? background;

  if (context.themeMode === "dark") {
    const fixed = context.fixedColors ?? {};
    const surfaces = {
      main: imagePalette?.average ?? currentBackground,
      header: fixed.main_header_color ?? imagePalette?.top ?? background,
      top: imagePalette?.top ?? currentBackground,
      tab: fixed.tab_background ?? imagePalette?.bottom ?? background,
      chat: chatBackground,
      input: fixed.chat_input_background_color ?? chatInputBackground,
      passcode: passcodeImagePalette?.average ?? fixed.passcode_background_color ?? passcodeBackground,
      accent: fixed.feature_primary_color ?? accentSeed,
      ink: seeds?.ink,
    };
    const passcode = passcodeForegrounds(surfaces.passcode, passcodeImagePalette?.passcodeText, context);
    return Object.fromEntries(slots.filter(slot => slot.kind === "color").map(slot => [slot.id,
      slot.role === "passcode_color" ? passcode.text : slot.role === "passcode_keypad_color" ? passcode.keypad : darkRoleColor(slot.role, surfaces)]));
  }

  const passcode = passcodeForegrounds(passcodeBackground, passcodeImagePalette?.passcodeText, context);
  const values: Partial<Record<ThemeAutoColorRecipe, string>> = {
    "background-average": backgroundRecommendation,
    "header-top": header,
    "surface-background": secondary,
    "tab-bottom": tab,
    "foreground-header": headerForeground,
    "foreground-background": foreground,
    "foreground-muted": muted,
    "cell-transparent": withThemeColorAlpha(background, 0),
    "cell-border": withThemeColorAlpha(foreground, 0.15),
    accent,
    "accent-pressed": adjustThemeColor(accent, readableThemeForeground(accent) === "#FFFFFF" ? -0.12 : 0.12),
    "accent-surface": accentSurface,
    "accent-surface-pressed": mixThemeColors(secondary, accent, 0.22),
    "chat-background-average": chatBackground,
    // 입력바는 채팅방 화면 **하단**에 붙어 있다. 탭바가 메인 배경의 아래쪽 색을 쓰는 것과 같은
    // 이유로 평균이 아니라 하단을 따라간다 — 위아래 색이 다른 이미지에서 평균을 쓰면 입력바만
    // 배경과 어긋난다. 이미지가 없으면 채팅방 배경색으로 떨어진다.
    "chat-background-bottom": chatInputBackground,
    "passcode-background-average": passcodeBackground,
    "passcode-foreground": passcode.text,
    "passcode-keypad-foreground": passcode.keypad,
  };

  return Object.fromEntries(
    slots.flatMap((slot) => slot.autoColorRecipe && values[slot.autoColorRecipe] ? [[slot.id, values[slot.autoColorRecipe]]] : []),
  ) as Record<string, string>;
}

export type BubbleTextPaletteContext = {
  mePalette: ImageColorPalette | null;
  youPalette: ImageColorPalette | null;
  myBubbleSurface: string;
  friendBubbleSurface: string;
};

export function buildBubbleTextRecommendations(slots: ThemeAssetSlot[], context: BubbleTextPaletteContext) {
  const meSurface = context.mePalette?.textSurface ?? context.mePalette?.average ?? themeColorRgbHex(context.myBubbleSurface, "#E4E6E9");
  const youSurface = context.youPalette?.textSurface ?? context.youPalette?.average ?? themeColorRgbHex(context.friendBubbleSurface, "#FFFFFF");
  const values: Partial<Record<ThemeAutoColorRecipe, string>> = {
    "bubble-me-text": readableThemeForeground(meSurface),
    "bubble-you-text": readableThemeForeground(youSurface),
  };

  return Object.fromEntries(
    slots.flatMap((slot) => slot.autoColorRecipe && values[slot.autoColorRecipe] ? [[slot.id, values[slot.autoColorRecipe]]] : []),
  ) as Record<string, string>;
}
