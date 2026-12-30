import { getContrastBackground, getMinimumContrastRatio, type ContrastContext } from "@/components/project/slotContrast";
import { getDefaultColor, getResolvedColor } from "@/components/project/projectModel";
import { autoMainPaletteCandidateId, autoToneCandidateId } from "@/lib/theme/autoColor";
import { mixThemeColors, parseThemeColor, setThemeColorRgb, themeColorContrast, themeColorRgbHex, withThemeColorAlpha } from "@/lib/theme/color";
import type { ThemeColorSeeds } from "@/lib/theme/colorSeeds";
import { fixedLightSurface } from "@/lib/theme/fixedSurfaces";
import {
  achromaticChroma, minimumIconContrast, minimumTextContrast, oklchToHex, recommendForegroundColors, recommendSurfaceColors, resolvePaletteTone, themeColorToOklch,
  type PaletteFamilyId, type PaletteRecommendation, type PaletteTone,
} from "@/lib/theme/paletteRecommendation";
import { isSlotColorLinked } from "@/lib/theme/project/colorResolution";
import type { ThemeMode } from "@/lib/theme/themeMode";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import type { ThemeResourceRole } from "@/lib/theme/types";

/** 색 추천이 읽는 테마 상태. 대비 경고가 쓰는 값에 테마 밝기와 배경 이미지 여부를 더했다. */
export type PaletteContext = ContrastContext & {
  themeMode?: ThemeMode;
  colorSeeds?: ThemeColorSeeds;
  /** 이미지가 덮고 있는 배경색 role. 색을 바꿔도 화면에 보이지 않고, 자동 맞춤이 이미지 평균색을 적어 둔 자리다. */
  imageBackedRoles?: readonly ThemeResourceRole[];
};

type SlotColorClass =
  | { kind: "surface" }
  | { kind: "text" | "icon" | "button"; minimumRatio: number; background: string };

/** 대비 기준이 따로 없지만 짝과 같은 자리에 그려지는 글자. 짝의 대비 상대를 쓴다. */
const contrastPartners: Partial<Record<ThemeResourceRole, { role: ThemeResourceRole; minimumRatio: number }>> = {
  chat_bubble_me_selected_color: { role: "chat_bubble_me_color", minimumRatio: minimumTextContrast },
  chat_bubble_you_selected_color: { role: "chat_bubble_you_color", minimumRatio: minimumTextContrast },
  notification_name_color: { role: "notification_text_color", minimumRatio: minimumTextContrast },
  direct_share_name_color: { role: "direct_share_text_color", minimumRatio: minimumTextContrast },
  feature_primary_pressed_color: { role: "feature_primary_color", minimumRatio: minimumIconContrast },
  main_body_cell_border_color: { role: "main_title_color", minimumRatio: minimumIconContrast },
  // 경고는 내지 않지만(자동값이 옅은 틴트다), 톤을 바꿀 때 바탕색으로 보고 메인 배경에 묻히게 하지 않는다.
  main_feature_browse_tab_color: { role: "main_title_color", minimumRatio: minimumIconContrast },
};
const buttonRoles = new Set<ThemeResourceRole>(["tab_light_banner_badge_background_color", "tab_banner_badge_background_color", "direct_share_button_color", "chat_send_button_color", "chat_send_highlighted_button_color"]);

function classify(role: ThemeResourceRole, context: ContrastContext): SlotColorClass {
  const partner = contrastPartners[role];
  const minimumRatio = partner?.minimumRatio ?? getMinimumContrastRatio(role);
  if (!minimumRatio) return { kind: "surface" };
  const { color } = getContrastBackground(partner?.role ?? role, context);
  return { kind: buttonRoles.has(role) ? "button" : minimumRatio >= minimumTextContrast ? "text" : "icon", minimumRatio, background: color };
}

function resolveColor(slot: ThemeAssetSlot, { colors, selections, templateId, template, slots }: ContrastContext) {
  return getResolvedColor(slot, colors, selections, templateId, template, slots) ?? getDefaultColor(slot, templateId, template);
}

/** 테마 밝기를 모르면 지금 바탕색으로 본다. 거의 투명한 바탕은 비쳐 보이는 메인 배경을 따른다. */
function isDarkSurface(slot: ThemeAssetSlot, context: PaletteContext) {
  if (context.themeMode) return context.themeMode === "dark";
  const own = resolveColor(slot, context);
  const main = context.slots.find((candidate) => candidate.role === "main_background_color");
  const color = (parseThemeColor(own)?.alpha ?? 0) < 0.5 && main ? resolveColor(main, context) : own;
  return (themeColorToOklch(color)?.lightness ?? 1) < 0.5;
}

export type SlotRecommendation = PaletteRecommendation & { kind: SlotColorClass["kind"] };

export function themeAccent(context: PaletteContext) {
  const feature = context.slots.find((candidate) => candidate.role === "feature_primary_color");
  const colors = [context.colorSeeds?.accent, feature && resolveColor(feature, context), context.template.accent];
  return colors.find((color) => color && (themeColorToOklch(color)?.chroma ?? 0) >= achromaticChroma)
    ?? colors.find((color) => color && parseThemeColor(color)) ?? "#808080";
}

function usesFixedLightSurface(role: ThemeResourceRole, context: PaletteContext) {
  return role === "main_title_color" || (role === "main_header_foreground_color" && context.platform === "ios");
}

/** 현재 색은 근접한 색을 합치고, 무채색은 명도 구간별 하나만 남긴다. */
export function distinctThemeColors(colors: string[]) {
  const result: string[] = [];
  const neutral = new Set<number>();
  for (const color of colors) {
    const value = themeColorToOklch(color);
    if (!value) continue;
    if (value.chroma < 0.025) {
      const group = Math.min(2, Math.floor(value.lightness * 3));
      if (neutral.has(group)) continue;
      neutral.add(group);
    }
    if (result.some((other) => {
      const a = themeColorToOklch(other)!;
      const radians = (value.hue - a.hue) * Math.PI / 180;
      return Math.hypot(value.lightness - a.lightness, value.chroma * Math.cos(radians) - a.chroma, value.chroma * Math.sin(radians)) < 0.045;
    })) continue;
    result.push(color);
  }
  return result;
}

/** 강조색과 배경에서 조합을 만들고 전경은 실제 투명도와 배경 대비를 지킨다. */
export function matchingThemeColors(slot: ThemeAssetSlot, context: PaletteContext) {
  const accent = themeAccent(context);
  const seed = themeColorToOklch(accent) ?? { lightness: 0.65, chroma: 0.1, hue: 0 };
  const chroma = seed.chroma < achromaticChroma ? 0 : Math.max(0.06, Math.min(0.18, seed.chroma));
  const make = (lightness: number, factor: number, offset = 0) => oklchToHex({ lightness, chroma: chroma * factor, hue: (seed.hue + offset + 360) % 360 });
  const backgroundSlot = context.slots.find((candidate) => candidate.role === "main_background_color");
  const background = backgroundSlot ? resolveColor(backgroundSlot, context) : context.template.defaults.mainBackground;
  const candidates = [make(0.85, 0.55), accent, make(0.42, 0.85), make(0.7, 1, -30), make(0.7, 1, 30), make(0.7, 1, 150), make(0.7, 1, 210), make(0.92, 0.45, -30), make(0.92, 0.45, 30), make(0.34, 0.8, -30), make(0.34, 0.8, 30), mixThemeColors(background, accent, 0.12)];
  const kind = classify(slot.role, context);
  if (kind.kind === "surface") return [...new Set(candidates.map((color) => themeColorRgbHex(color)))];
  const alpha = slot.role === "main_body_cell_border_color" ? 1 : parseThemeColor(resolveColor(slot, context))?.alpha ?? 1;
  const fixed = usesFixedLightSurface(slot.role, context);
  const result = candidates.flatMap((candidate) => {
    const rawTone = themeColorToOklch(candidate)!;
    const tone = rawTone.chroma < achromaticChroma ? { ...rawTone, chroma: 0, hue: 0 } : rawTone;
    const solved = recommendForegroundColors({ tone, background: kind.background, minimumRatio: kind.minimumRatio, alpha, vivid: kind.kind !== "text" });
    if (solved.alphaTooLow) return [];
    const options = [...solved.primary, ...(tone.chroma ? solved.companion : [])].map(({ color }) => color).filter((color) => {
      const foreground = alpha < 1 ? withThemeColorAlpha(color, alpha) : color;
      return themeColorContrast(foreground, kind.background) >= kind.minimumRatio && (!fixed || themeColorContrast(foreground, fixedLightSurface) >= minimumIconContrast);
    });
    if (!options.length) return [];
    return [options.reduce((best, color) => Math.abs(themeColorToOklch(color)!.lightness - tone.lightness) < Math.abs(themeColorToOklch(best)!.lightness - tone.lightness) ? color : best)];
  });
  return [...new Set(result)];
}

/** 이 슬롯의 역할과 실제 바탕에 맞는 색. `seedColor`는 "지금 색" 계열의 기준이다. */
export function recommendSlotColors(slot: ThemeAssetSlot, family: PaletteFamilyId, seedColor: string, context: PaletteContext): SlotRecommendation {
  const tone = resolvePaletteTone(family, seedColor, themeAccent(context));
  return recommendForTone(slot, tone, context);
}

function recommendForTone(slot: ThemeAssetSlot, tone: PaletteTone, context: PaletteContext): SlotRecommendation {
  const slotClass = classify(slot.role, context);
  if (slotClass.kind === "surface") return { kind: "surface", ...recommendSurfaceColors(tone, isDarkSurface(slot, context)) };
  // 테두리는 일부러 옅게 비치는 선이라 투명도를 높이라고 하지 않는다.
  const alpha = slot.role === "main_body_cell_border_color" ? 1 : parseThemeColor(resolveColor(slot, context))?.alpha ?? 1;
  return {
    kind: slotClass.kind,
    ...recommendForegroundColors({ tone, background: slotClass.background, minimumRatio: slotClass.minimumRatio, alpha, vivid: slotClass.kind !== "text" }),
  };
}

/** 추천 결과가 달라질 수 있는 대비 입력(바탕색·최소 대비·투명도·밝은/어두운 바탕). 값이 같으면 같은 슬롯의 추천 목록도 같다. */
export function recommendationInputsKey(slot: ThemeAssetSlot, context: PaletteContext) {
  const slotClass = classify(slot.role, context);
  if (slotClass.kind === "surface") return `surface|${isDarkSurface(slot, context)}`;
  const alpha = slot.role === "main_body_cell_border_color" ? 1 : parseThemeColor(resolveColor(slot, context))?.alpha ?? 1;
  return `${slotClass.kind}|${slotClass.background}|${slotClass.minimumRatio}|${alpha}`;
}

/** 추천 색에서 고른 스와치. `step`은 계열 줄의 단계이고, 함께 쓰기 줄에서 골랐으면 없다. */
export type TonePick = { color: string; family: PaletteFamilyId; seedColor: string; step?: number };
export type ThemeTonePlan = {
  value: string;
  /** 고른 슬롯 말고 함께 바뀌는 슬롯의 색. */
  values: Record<string, string>;
  /** `values` 중 실제로 색이 달라지는 곳. 0이면 고른 슬롯만 바뀐다. */
  changedCount: number;
  /** 직접 고른 색이라 그대로 뒀는데 새 바탕에서 읽기 어려워진 곳. */
  unreadableDirectSlots: ThemeAssetSlot[];
  fixedSurfaceConflicts: ThemeAssetSlot[];
};

const mutedRoles = new Set<ThemeResourceRole>(["main_description_color", "main_description_pressed_color", "tab_paragraph_color", "tab_paragraph_pressed_color", "tab_text_color"]);
const cardRoles = new Set<ThemeResourceRole>(["chat_input_background_color", "main_body_cell_color", "main_body_secondary_cell_color"]);
const accentSurfaceRoles = new Set<ThemeResourceRole>(["direct_share_background_color", "notification_background_color", "notification_background_pressed_color", "bottom_banner_background_color"]);

/**
 * 고른 색에 맞춰 테마 전체의 톤을 계산한다. 초안은 바꾸지 않는다.
 *
 * - 바꾸는 곳: 배경에 자동으로 맞춘 색과 이전 톤으로 맞춘 색. 기준 색에 연동된 색은 새 기준 색을 스스로 따라가므로 연동을
 *   끊지 않고, 따라간 결과가 읽히지 않을 때만 톤 색을 준다.
 * - 바꾸지 않는 곳: 직접 고른 색, 이미지가 덮은 배경색.
 */
export function planThemeTone(slot: ThemeAssetSlot, pick: TonePick, context: PaletteContext): ThemeTonePlan {
  const tone = resolvePaletteTone(pick.family, pick.seedColor, themeAccent(context));
  const value = setThemeColorRgb(resolveColor(slot, context), pick.color);
  const imageBacked = new Set(context.imageBackedRoles);
  const others = context.slots.filter((other) => other.kind === "color" && other.id !== slot.id && parseThemeColor(resolveColor(other, context)));
  const isManaged = (other: ThemeAssetSlot) => context.selections[other.id] === autoMainPaletteCandidateId || context.selections[other.id] === autoToneCandidateId;
  const managed = others.filter((other) => isManaged(other) && !imageBacked.has(other.role));
  const isLinked = (other: ThemeAssetSlot) => isSlotColorLinked(other, context.colors, context.selections, context.templateId, context.template, context.slots);
  const linked = others.filter((other) => !isManaged(other) && isLinked(other));
  const direct = others.filter((other) => !isManaged(other) && !isLinked(other));

  const pickedClass = classify(slot.role, context).kind;
  const pickedSurfaceStep = pickedClass === "surface" ? pick.step : undefined;
  const textStep = pickedClass === "text" && pick.step !== undefined ? pick.step : 4;
  const surfaces = managed.filter((other) => classify(other.role, context).kind === "surface");
  const foregrounds = managed.filter((other) => !surfaces.includes(other));

  const base: PaletteContext = { ...context, colors: { ...context.colors, [slot.id]: value }, selections: { ...context.selections, [slot.id]: undefined } };
  const withColors = (from: PaletteContext, values: Record<string, string>): PaletteContext => ({ ...from, colors: { ...from.colors, ...values } });
  const isReadable = (target: ThemeAssetSlot, at: PaletteContext) => {
    const slotClass = classify(target.role, at);
    return slotClass.kind === "surface" || themeColorContrast(resolveColor(target, at), slotClass.background) >= slotClass.minimumRatio;
  };

  const surfaceValues = (step: number) => Object.fromEntries(surfaces.map((other) => {
    const offset = step >= 6 ? 0 : cardRoles.has(other.role) ? -1 : accentSurfaceRoles.has(other.role) ? 1 : 0;
    const { primary } = recommendSurfaceColors(tone, isDarkSurface(other, context));
    let color = nearestStep(primary, step + offset);
    if (step >= 6 && (cardRoles.has(other.role) || accentSurfaceRoles.has(other.role))) {
      const lch = themeColorToOklch(color)!;
      color = oklchToHex({ ...lch, lightness: Math.min(0.95, lch.lightness + (cardRoles.has(other.role) ? 0.07 : 0.04)) });
    }
    return [other.id, setThemeColorRgb(resolveColor(other, context), color)];
  }));
  // 글자색을 골랐으면 그 글자가 읽히는 바탕 단계를 찾는다. 어떤 단계도 안 되면 바탕은 그대로 두고 바탕 위 색만 맞춘다.
  const candidateSteps = pickedSurfaceStep !== undefined ? [pickedSurfaceStep] : [1, 0, 2, 3, 4, 5];
  const pickedReadable = isReadable(slot, base);
  const surfacePlan = candidateSteps.map(surfaceValues).find((values) => !pickedReadable || isReadable(slot, withColors(base, values))) ?? {};
  const values: Record<string, string> = { ...surfacePlan };
  let current = withColors(base, values);

  const applyForeground = (other: ThemeAssetSlot) => {
    const recommendation = recommendForTone(other, tone, current);
    const step = recommendation.kind !== "text" && recommendation.kind !== "icon" ? 3 : mutedRoles.has(other.role) ? textStep - 2 : textStep;
    const alpha = parseThemeColor(resolveColor(other, current))?.alpha ?? 1;
    const fixedSafe = usesFixedLightSurface(other.role, current) ? recommendation.primary.filter(({ color }) => themeColorContrast(withThemeColorAlpha(color, alpha), fixedLightSurface) >= minimumIconContrast) : [];
    values[other.id] = setThemeColorRgb(resolveColor(other, current), nearestStep(fixedSafe.length ? fixedSafe : recommendation.primary, step));
    current = withColors(current, values);
  };
  foregrounds.forEach(applyForeground);
  // 연동끼리도 서로를 바탕으로 쓰므로(전송 버튼 ↔ 아이콘) 앞에서 고친 값이 반영된 상태로 차례로 확인한다.
  for (const other of linked) if (!isReadable(other, current) && !imageBacked.has(other.role)) applyForeground(other);

  return {
    value,
    values,
    changedCount: others.filter((other) => values[other.id] && values[other.id].toUpperCase() !== resolveColor(other, context).toUpperCase()).length,
    unreadableDirectSlots: direct.filter((other) => isReadable(other, context) && !isReadable(other, current)),
    fixedSurfaceConflicts: context.slots.filter((other) => other.kind === "color" && usesFixedLightSurface(other.role, current) && themeColorContrast(resolveColor(other, current), fixedLightSurface) < minimumIconContrast),
  };
}

/** 비슷한 색을 합치면서 빠진 단계는 가장 가까운 단계로 대신한다. */
function nearestStep(swatches: PaletteRecommendation["primary"], step: number) {
  const target = Math.max(0, Math.min(Math.max(...swatches.map((swatch) => swatch.step)), step));
  return swatches.reduce((best, swatch) => (Math.abs(swatch.step - target) < Math.abs(best.step - target) ? swatch : best)).color;
}
