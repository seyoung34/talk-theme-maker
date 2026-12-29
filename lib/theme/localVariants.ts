import { ensureThemeHueContrast, mixThemeColors, parseThemeColor, readableThemeForeground, themeColorContrast, themeColorRgbHex, withThemeColorAlpha } from "@/lib/theme/color";
import type { ThemeColorSeeds } from "@/lib/theme/colorSeeds";
import { getBubbleTextColorForFill } from "@/lib/theme/bubbleBuilder/geometry";
import type { BubbleShapePreset } from "@/lib/theme/bubbleBuilder/types";
import type { BubbleBodyRole, BubbleBodyStyle, BubbleBodyStyleMap } from "@/lib/theme/engineResult/compose/bodyStyle";
import { darkThemeSurface, type ThemeMode } from "@/lib/theme/themeMode";

/**
 * 그림을 새로 그리지 않고 색·말풍선 모양만 바꾸는 A/B 시안. 생성 호출도 크레딧도 쓰지 않는 순수 계산이다.
 */
export type LocalMood = "warm" | "cool" | "calm" | "vivid" | "light";
export type LocalShape = "round" | "sharp";
export type LocalBorder = "soft" | "none";
export type LocalIntent = { mood?: LocalMood; dark?: boolean; shape?: LocalShape; border?: LocalBorder };

const moodPatterns: [LocalMood, RegExp][] = [
  ["warm", /따뜻(한|하게|해)?|따듯(한|하게|해)?|포근(한|하게|해)?|아늑(한|하게|해)?|온화(한|하게)?|웜톤/g],
  ["cool", /시원(한|하게|해)?|청량(한|하게|해)?|쿨톤/g],
  ["calm", /차분(한|하게|해)?|잔잔(한|하게|해)?|은은(한|하게|해)?|편안(한|하게|해)?|톤\s*다운/g],
  ["vivid", /선명(한|하게|해)?|화사(한|하게|해)?|생생(한|하게|해)?|또렷(한|하게|해)?|쨍(한|하게|해)?|비비드(한|하게)?|발랄(한|하게|해)?/g],
  ["light", /밝은|밝게|밝혀|환한|환하게/g],
];
const darkPattern = /어둡게|어두운|어둡|다크\s*(모드)?|야간|밤(?=\s|$|분위기|느낌|처럼|같)/g;
const shapePatterns: [LocalShape, RegExp][] = [
  ["round", /둥글(게|둥글하게)?|둥근|동글(동글)?(하게|한)?/g],
  ["sharp", /각지게|각진|네모(나게|난|지게)?/g],
];
const borderPatterns: [LocalBorder, RegExp][] = [
  ["none", /테두리(를|는|가|도)?\s*(없이|없게|없애|빼|제거(해)?)/g],
  ["soft", /테두리(를|는|가|도)?\s*(더\s*)?(연하게|연한|옅게|옅은|흐리게|얇게|얇은|부드럽게)/g],
];
/** 로컬 요청에 섞여도 뜻을 바꾸지 않는 말. 이 밖의 말이 하나라도 남으면 엔진이 맡는다. */
const filler = /해\s*주세요|해\s*줄래|해\s*줘|해\s*봐|주세요|줄래|줘|바꿔|바꾸기|변경(해)?|만들어|부탁(해)?(요)?|그리고|전체적?(으로|인)?|전부|모두|테마|화면|분위기|느낌|색감|색상|색깔|컬러|색|톤|배경색|배경|글자|말풍선|조금|살짝|훨씬|약간|좀|더|나게|처럼|같은|같이|하게|하고|해서|해|게|으로|로|을|를|이|가|은|는|의|도|요|고|[\s.,!?~]/g;

export function parseLocalIntent(text: string): LocalIntent | null {
  // "따뜻한 테마"처럼 새 테마를 주문하는 말은 생성 요청이다.
  if (/(한|운|은|진|난|근)\s*테마/.test(text)) return null;
  let rest = text.trim();
  const intent: LocalIntent = {};
  const take = (pattern: RegExp) => {
    const next = rest.replace(pattern, " ");
    const found = next !== rest;
    rest = next;
    return found;
  };
  for (const [border, pattern] of borderPatterns) if (take(pattern)) intent.border ??= border;
  for (const [shape, pattern] of shapePatterns) if (take(pattern)) intent.shape ??= shape;
  if (take(darkPattern)) intent.dark = true;
  for (const [mood, pattern] of moodPatterns) if (take(pattern)) intent.mood ??= mood;
  if (!Object.keys(intent).length || (intent.dark && intent.mood === "light")) return null;
  return rest.replace(filler, "") ? null : intent;
}

export type LocalColorSlot = { id: string; role: string; value?: string };
export type LocalVariantInput = {
  /** 지금 플랫폼의 색 슬롯과 화면에 보이는 값. */
  slots: LocalColorSlot[];
  /** 사용자가 직접 고른 role. 값은 바꾸지 않고, 글자색이면 그 바탕도 읽히는 쪽을 지킨다. */
  pinned: ReadonlySet<string>;
  /** 배경 이미지가 덮는 표면의 실제 색. 이 표면색은 바꾸지 않는다. */
  imageSurfaces?: Partial<Record<string, string>>;
  themeMode?: ThemeMode;
  colorSeeds?: ThemeColorSeeds;
  /** 다시 합성할 수 있는 말풍선. 직접 올린 말풍선은 넣지 않는다. */
  bubbles: { role: BubbleBodyRole; fill: string; borderColor: string; borderWidth: number; preset: BubbleShapePreset; radius: number }[];
};

export type LocalVariant = {
  id: "A" | "B";
  label: string;
  swatches: string[];
  colors: Record<string, string>;
  themeMode?: ThemeMode;
  colorSeeds?: ThemeColorSeeds;
  bubbles?: { roles: BubbleBodyRole[]; style: BubbleBodyStyleMap; shape: Partial<Record<BubbleBodyRole, { preset: BubbleShapePreset; radius: number }>> };
};

type Tone = { label: string; hue: string; surface: number; accent: number; saturate?: number; lighten?: number };

const tones: Record<LocalMood, [Tone, Tone]> = {
  warm: [{ label: "살구", hue: "#FF9A6B", surface: 0.1, accent: 0.55 }, { label: "허니", hue: "#F5B63F", surface: 0.18, accent: 0.65 }],
  cool: [{ label: "블루", hue: "#5B9BFF", surface: 0.1, accent: 0.55 }, { label: "민트", hue: "#38C9B0", surface: 0.16, accent: 0.65 }],
  calm: [{ label: "블루그레이", hue: "#7F91AB", surface: 0.12, accent: 0.55, saturate: -0.3 }, { label: "세이지", hue: "#8BA88E", surface: 0.18, accent: 0.65, saturate: -0.2 }],
  vivid: [{ label: "비비드", hue: "#FF5C8A", surface: 0.07, accent: 0.45, saturate: 0.35 }, { label: "팝", hue: "#7C5CFF", surface: 0.12, accent: 0.6, saturate: 0.5 }],
  light: [{ label: "화이트", hue: "#FFFFFF", surface: 0.6, accent: 0.1, lighten: 0.1 }, { label: "크림", hue: "#FFF3D6", surface: 0.75, accent: 0.15, lighten: 0.1 }],
};
const darkTones: [{ label: string; hue: string }, { label: string; hue: string }] = [{ label: "네이비", hue: "#111A33" }, { label: "차콜", hue: "#1C1B1A" }];

const surfaceRoles = new Set([
  "main_header_color", "main_background_color", "tab_background", "chat_background_color", "chat_input_background_color",
  "passcode_background_color", "passcode_keypad_background_color", "passcode_keypad_pressed_background_color",
  "main_body_cell_color", "main_body_secondary_cell_color", "main_feature_browse_tab_color", "direct_share_background_color",
  "notification_background_color", "notification_background_pressed_color", "bottom_banner_background_color",
  "chat_menu_button_color", "chat_button_background_color",
]);
const accentRoles = new Set([
  "feature_primary_color", "feature_primary_pressed_color", "direct_share_button_color", "tab_light_banner_badge_background_color",
  "tab_banner_badge_background_color", "chat_send_button_color", "chat_send_highlighted_button_color", "chat_unread_count_color",
]);

function contentSurface(role: string) {
  if (/^chat_(input|button|menu)/.test(role)) return "chat_input_background_color";
  if (/^chat_send/.test(role)) return "chat_send_button_color";
  if (/^chat_/.test(role)) return "chat_background_color";
  if (/^passcode_keypad/.test(role)) return "passcode_keypad_background_color";
  if (/^passcode_/.test(role)) return "passcode_background_color";
  if (/^notification_/.test(role)) return "notification_background_color";
  if (/^direct_share_/.test(role)) return "direct_share_background_color";
  if (role === "tab_text_color") return "tab_background";
  if (role === "main_header_foreground_color") return "main_header_color";
  return "main_background_color";
}

/** 회색은 그대로 두고 색이 있는 값만 채도를 바꾼다. */
function saturate(color: string, amount: number) {
  const parsed = parseThemeColor(color);
  if (!parsed) return color;
  const mean = (parsed.red + parsed.green + parsed.blue) / 3;
  const channel = (value: number) => Math.max(0, Math.min(255, Math.round(mean + (value - mean) * (1 + amount)))).toString(16).padStart(2, "0").toUpperCase();
  return `#${channel(parsed.red)}${channel(parsed.green)}${channel(parsed.blue)}`;
}

function keepAlpha(source: string, rgb: string) {
  const parsed = parseThemeColor(source);
  return parsed?.hasExplicitAlpha ? withThemeColorAlpha(rgb, parsed.alpha) : rgb;
}

function buildVariant(input: LocalVariantInput, intent: LocalIntent, index: 0 | 1): LocalVariant {
  const tone = intent.mood ? tones[intent.mood][index] : undefined;
  const night = intent.dark ? darkTones[index] : undefined;
  const recolors = Boolean(tone || night);
  const current = new Map(input.slots.flatMap((slot) => slot.value && parseThemeColor(slot.value) ? [[slot.role, slot.value] as const] : []));
  const surfaceFallback = input.themeMode === "dark" ? darkThemeSurface : "#FFFFFF";
  const before = (role: string): string => input.imageSurfaces?.[role] ?? current.get(role) ?? (role === "main_background_color" ? surfaceFallback : before("main_background_color"));

  const tintSurface = (color: string) => {
    let rgb = themeColorRgbHex(color);
    if (night) rgb = mixThemeColors(rgb, night.hue, 0.86);
    else if (input.themeMode === "dark" && intent.mood === "light") rgb = mixThemeColors(rgb, "#FFFFFF", 0.9);
    if (tone) rgb = mixThemeColors(saturate(rgb, tone.saturate ?? 0), tone.hue, tone.surface);
    return keepAlpha(color, rgb);
  };
  const tintAccent = (color: string) => {
    let rgb = themeColorRgbHex(color);
    if (tone) rgb = mixThemeColors(saturate(rgb, tone.saturate ?? 0), tone.hue === "#FFFFFF" || tone.lighten ? "#FFFFFF" : tone.hue, tone.accent);
    else if (night) rgb = mixThemeColors(rgb, index === 0 ? "#8FA8FF" : "#E8E2D8", 0.3);
    return keepAlpha(color, rgb);
  };

  /** 직접 고른 글자색이 놓인 바탕은 덜 읽히게 만들지 않는다. */
  const hurtsPinnedText = (surfaceRole: string, next: string) => input.slots.some((slot) => input.pinned.has(slot.role) && current.has(slot.role)
    && !surfaceRoles.has(slot.role) && !accentRoles.has(slot.role) && contentSurface(slot.role) === surfaceRole
    && themeColorContrast(current.get(slot.role)!, next) < Math.min(3, themeColorContrast(current.get(slot.role)!, before(surfaceRole))));

  const after = new Map<string, string>();
  const resolved = (role: string) => input.imageSurfaces?.[role] ?? after.get(role) ?? before(role);
  const writable = input.slots.filter((slot) => current.has(slot.role) && !input.pinned.has(slot.role)
    && !input.imageSurfaces?.[slot.role] && !slot.role.startsWith("chat_bubble_"));

  if (recolors) {
    for (const slot of writable) {
      if (!surfaceRoles.has(slot.role)) continue;
      const next = tintSurface(current.get(slot.role)!);
      if (!hurtsPinnedText(slot.role, next)) after.set(slot.role, next);
    }
    for (const slot of writable) {
      if (!accentRoles.has(slot.role)) continue;
      const color = current.get(slot.role)!;
      const surface = resolved(contentSurface(slot.role));
      const minimum = Math.min(3, themeColorContrast(color, before(contentSurface(slot.role))));
      after.set(slot.role, keepAlpha(color, ensureThemeHueContrast(themeColorRgbHex(tintAccent(color)), surface, Math.max(1, minimum))));
    }
    for (const slot of writable) {
      if (surfaceRoles.has(slot.role) || accentRoles.has(slot.role)) continue;
      const color = current.get(slot.role)!;
      const surfaceRole = contentSurface(slot.role);
      const original = themeColorContrast(color, before(surfaceRole));
      // 원래의 강약은 남기되 본문 기준(4.5:1)보다 흐려지지는 않게 한다. 장식처럼 원래 옅던 값은 그대로 둔다.
      const minimum = original < 1.5 ? 1 : Math.min(4.5, original);
      const tinted = tone && !/^#?(FFFFFF|000000)$/i.test(themeColorRgbHex(color)) ? mixThemeColors(themeColorRgbHex(color), tone.hue, 0.15) : themeColorRgbHex(color);
      const surface = resolved(surfaceRole);
      const readable = themeColorContrast(tinted, surface) >= minimum ? tinted : ensureThemeHueContrast(tinted, surface, minimum);
      after.set(slot.role, keepAlpha(color, readable));
    }
  }

  const colors = Object.fromEntries(input.slots.flatMap((slot) => {
    const next = after.get(slot.role);
    return next && next.toUpperCase() !== current.get(slot.role)!.toUpperCase() ? [[slot.id, next]] : [];
  }));

  const bubbles = buildBubbles(input, intent, index, tone?.hue, night?.hue);
  const accentRole = "feature_primary_color";
  const accent = after.get(accentRole) ?? current.get(accentRole);
  const bubbleSwatch = bubbles?.style[bubbles.roles.find((role) => role.startsWith("bubble_me_")) ?? bubbles.roles[0]]?.fill;
  const swatches = [resolved("main_background_color"), accent ?? resolved("tab_background"), bubbleSwatch ?? input.bubbles[0]?.fill ?? resolved("main_title_color")]
    .map((value) => themeColorRgbHex(value));

  const shapeLabel = intent.shape === "round" ? ["둥글게", "알약"] : intent.shape === "sharp" ? ["살짝 각", "네모"] : intent.border === "soft" ? ["연한 테두리", "얇은 테두리"] : ["테두리 없음", "톤 채움"];
  const themeMode = night ? "dark" : intent.mood === "light" && input.themeMode === "dark" ? "light" : undefined;
  const accentSeed = tone || night ? accent && themeColorRgbHex(accent) : undefined;
  return {
    id: index === 0 ? "A" : "B",
    label: tone?.label ?? night?.label ?? shapeLabel[index],
    swatches,
    colors,
    ...(themeMode ? { themeMode } : {}),
    ...(accentSeed ? { colorSeeds: { ...input.colorSeeds, accent: accentSeed, ...(themeMode ? { ink: undefined, lockSurface: undefined } : {}) } } : {}),
    ...(bubbles ? { bubbles } : {}),
  };
}

/** 없앤 테두리의 색을 면에 옅게 옮긴다. 테두리가 면과 같은 색이면 밝기를 살짝 바꾸며, 글자는 계속 읽혀야 한다. */
function tonedFill(fill: string, borderColor: string) {
  const candidates = [mixThemeColors(fill, borderColor, 0.18), mixThemeColors(fill, readableThemeForeground(fill), 0.1), mixThemeColors(fill, "#FFFFFF", 0.25), mixThemeColors(fill, "#000000", 0.25)];
  return candidates.find((color) => color.toUpperCase() !== fill.toUpperCase() && themeColorContrast(getBubbleTextColorForFill(color), color) >= 4.5) ?? candidates[1];
}

function buildBubbles(input: LocalVariantInput, intent: LocalIntent, index: 0 | 1, hue?: string, nightHue?: string): LocalVariant["bubbles"] {
  if (!input.bubbles.length) return undefined;
  const style: BubbleBodyStyleMap = {};
  const shape: NonNullable<LocalVariant["bubbles"]>["shape"] = {};
  for (const bubble of input.bubbles) {
    const next: BubbleBodyStyle = {};
    const mine = bubble.role.startsWith("bubble_me_");
    let fill = bubble.fill;
    if (nightHue) fill = mixThemeColors(fill, nightHue, mine ? 0.55 : 0.72);
    if (hue) fill = mixThemeColors(fill, hue, (index === 0 ? 0.14 : 0.24) * (mine ? 1.4 : 1));
    // 말풍선 글자는 흰색이나 짙은 색 하나다. 읽히지 않는 중간 밝기는 밀어낸다.
    if (fill !== bubble.fill) {
      const text = getBubbleTextColorForFill(fill);
      for (let step = 0; step < 5 && themeColorContrast(text, fill) < 4.5; step += 1) fill = mixThemeColors(fill, readableThemeForeground(text), 0.2);
      next.fill = fill.toUpperCase();
    }
    if (intent.border === "soft") {
      next.borderColor = mixThemeColors(bubble.borderColor, fill, index === 0 ? 0.65 : 0.35).toUpperCase();
      next.borderWidth = index === 0 ? bubble.borderWidth : Math.max(0, Math.min(1, bubble.borderWidth / 2));
    } else if (intent.border === "none") {
      // 두 안 모두 테두리를 없애고, B는 면 색으로 구분한다. A도 면 색을 적어야 B를 적용한 뒤 A로 돌아온다.
      next.borderWidth = 0;
      next.fill = (index === 0 ? fill : tonedFill(fill, bubble.borderColor)).toUpperCase();
    }
    if (intent.shape === "round") shape[bubble.role] = index === 0 ? { preset: "rounded", radius: Math.max(44, bubble.radius + 16) } : { preset: "capsule", radius: Math.max(44, bubble.radius) };
    else if (intent.shape === "sharp") shape[bubble.role] = index === 0 ? { preset: "rounded", radius: Math.min(16, bubble.radius) } : { preset: "square", radius: 0 };
    if (Object.keys(next).length) style[bubble.role] = next;
  }
  const roles = input.bubbles.map((bubble) => bubble.role).filter((role) => style[role] || shape[role]);
  return roles.length ? { roles, style, shape } : undefined;
}

/** 바꿀 것이 없거나 두 안이 같으면 `null`. */
export function buildLocalVariants(input: LocalVariantInput, intent: LocalIntent): [LocalVariant, LocalVariant] | null {
  const variants: [LocalVariant, LocalVariant] = [buildVariant(input, intent, 0), buildVariant(input, intent, 1)];
  const effect = ({ colors, bubbles }: LocalVariant) => JSON.stringify([colors, bubbles]);
  const empty = ({ colors, bubbles }: LocalVariant) => !Object.keys(colors).length && !bubbles;
  return variants.some(empty) || effect(variants[0]) === effect(variants[1]) ? null : variants;
}
