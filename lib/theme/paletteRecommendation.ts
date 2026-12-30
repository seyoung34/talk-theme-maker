import { mixThemeColors, parseThemeColor, themeColorContrast, themeColorRgbHex, withThemeColorAlpha } from "@/lib/theme/color";

/**
 * OKLCH 기반 색 추천. 화면·저장소를 모르는 순수 함수만 둔다.
 *
 * 계열(색상각 H, 기준 채도 C)을 하나 고르면 역할에 맞는 여섯 단계를 만든다. 바탕은 명도 표를 따르고,
 * 바탕 위에 놓이는 색은 **대비 목표를 먼저 정하고** 그 대비가 나오는 명도를 찾는다. 그래서 추천한 색은 항상 읽힌다.
 */

export const minimumTextContrast = 4.5;
export const minimumIconContrast = 3;

export type PaletteTone = { /** 무채색이면 색상각이 뜻이 없어 `chroma`가 0이다. */ hue: number; chroma: number };
export type Oklch = { lightness: number; chroma: number; hue: number };

const presetFamilies = [
  { id: "pink", label: "핑크", hue: 2, chroma: 0.07 },
  { id: "peach", label: "피치", hue: 50, chroma: 0.07 },
  { id: "butter", label: "버터", hue: 95, chroma: 0.085 },
  { id: "mint", label: "민트", hue: 165, chroma: 0.065 },
  { id: "sky", label: "스카이", hue: 235, chroma: 0.06 },
  { id: "lavender", label: "라벤더", hue: 300, chroma: 0.065 },
  { id: "beige", label: "베이지", hue: 70, chroma: 0.03 },
  { id: "mono", label: "모노", hue: 0, chroma: 0 },
] as const;

export type PaletteFamilyId = "current" | (typeof presetFamilies)[number]["id"];
export const paletteFamilies: readonly { id: PaletteFamilyId; label: string }[] = [{ id: "current", label: "지금 색" }, ...presetFamilies.map(({ id, label }) => ({ id, label }))];
export const getPaletteFamilyLabel = (id: PaletteFamilyId) => paletteFamilies.find((family) => family.id === id)!.label;

/** 이보다 채도가 낮으면 색상각이 반올림 오차에 휘둘리므로 무채색으로 본다. */
export const achromaticChroma = 0.012;
const currentToneChroma = 0.07;

/** `current`는 지금 색의 색상각을 쓰고, 지금 색이 무채색이면 테마 강조색을 쓴다. 채도는 고정해 고를수록 흐려지지 않게 한다. */
export function resolvePaletteTone(family: PaletteFamilyId, currentColor: string, accentColor?: string): PaletteTone {
  const preset = presetFamilies.find((item) => item.id === family);
  if (preset) return { hue: preset.hue, chroma: preset.chroma };
  for (const color of [currentColor, accentColor]) {
    const oklch = color ? themeColorToOklch(color) : null;
    if (oklch && oklch.chroma >= achromaticChroma) return { hue: oklch.hue, chroma: currentToneChroma };
  }
  return { hue: 0, chroma: 0 };
}

/** `step`은 0(가장 연함/대비가 낮음)~5다. 비슷한 색을 합치면 번호가 건너뛸 수 있다. */
export type PaletteSwatch = { color: string; step: number };
export type PaletteRecommendation = {
  primary: PaletteSwatch[];
  /** 이웃색과 포인트색. */
  companion: PaletteSwatch[];
  /** 지금 투명도로는 어떤 색도 기준 대비를 넘지 못한다. */
  alphaTooLow?: boolean;
};

const surfaceTables = {
  light: { lightness: [0.975, 0.955, 0.93, 0.905, 0.875, 0.84], chroma: [0.25, 0.42, 0.62, 0.8, 0.95, 1], companionLightness: [0.94, 0.885], companionChroma: 0.75 },
  dark: { lightness: [0.19, 0.225, 0.26, 0.3, 0.345, 0.39], chroma: [0.25, 0.32, 0.4, 0.46, 0.52, 0.58], companionLightness: [0.25, 0.33], companionChroma: 0.45 },
};
export const paletteStepCount = surfaceTables.light.lightness.length;

/** 무채색에는 이웃 색상각이 없다. 어디에나 어울리는 연한 세 색을 곁들인다. */
function companionTones(tone: PaletteTone): PaletteTone[] {
  if (tone.chroma === 0) return [{ hue: 2, chroma: 0.05 }, { hue: 235, chroma: 0.05 }, { hue: 70, chroma: 0.03 }];
  return [-35, 35, 180].map((offset) => ({ hue: (tone.hue + offset + 360) % 360, chroma: tone.chroma }));
}

/** 바탕색(배경·말풍선 바탕) 추천. */
export function recommendSurfaceColors(tone: PaletteTone, dark: boolean): PaletteRecommendation {
  const table = dark ? surfaceTables.dark : surfaceTables.light;
  const primary = table.lightness.map((lightness, step) => ({ step, color: oklchToHex({ lightness, chroma: tone.chroma * table.chroma[step], hue: tone.hue }) }));
  // 기존 여섯 단계의 의미는 유지하고, 테마 밝기와 무관하게 선명한 색과 깊은 색을 덧붙인다.
  primary.push(
    { step: 6, color: oklchToHex({ lightness: 0.67, chroma: tone.chroma * 2, hue: tone.hue }) },
    { step: 7, color: oklchToHex({ lightness: 0.32, chroma: tone.chroma * 1.5, hue: tone.hue }) },
  );
  const companion = companionTones(tone).flatMap(({ hue, chroma }) => table.companionLightness.map((lightness) => oklchToHex({ lightness, chroma: chroma * table.companionChroma, hue })));
  return finish(primary, companion);
}

export type ForegroundOptions = {
  tone: PaletteTone;
  /** 대비 상대의 실제 색. 버튼·배지는 그 위에 놓이는 아이콘·글자색이다. */
  background: string;
  minimumRatio: number;
  /** 이 슬롯이 그대로 간직하는 투명도(0~1, `parseThemeColor`의 값). 합성된 색으로 대비를 재므로 퍼센트로 반올림하면 안 된다. */
  alpha?: number;
  /** 글자보다 면적이 커서 채도를 조금 더 준다. */
  vivid?: boolean;
};

/** 바탕 위에 놓이는 색(글자·아이콘·버튼) 추천. 돌려주는 색은 모두 `minimumRatio` 이상이다. */
export function recommendForegroundColors({ tone, background, minimumRatio, alpha = 1, vivid = false }: ForegroundOptions): PaletteRecommendation {
  const contrastAt = (value: number) => (hex: string) => themeColorContrast(value >= 1 ? hex : withThemeColorAlpha(hex, value), background);
  const reach = (contrast: (hex: string) => number) => Math.max(contrast("#FFFFFF"), contrast("#000000"));
  const alphaTooLow = alpha < 1 && reach(contrastAt(alpha)) < minimumRatio;
  const contrast = contrastAt(alphaTooLow ? 1 : alpha);
  const lighter = contrast("#FFFFFF") >= contrast("#000000");
  const max = reach(contrast);
  const top = Math.max(minimumRatio, Math.min(13, max * 0.98));
  const low = Math.min(minimumRatio * 1.03, top);
  const targets = Array.from({ length: paletteStepCount }, (_, step) => low * (top / low) ** (step / (paletteStepCount - 1)));
  const start = themeColorToOklch(opaqueOver(background))?.lightness ?? (lighter ? 0 : 1);
  const boost = vivid ? 1.9 : 1.4;
  const solve = ({ hue, chroma }: PaletteTone, target: number) =>
    solveForContrast({ hue, chroma: chroma === 0 ? 0 : Math.max(0.03, chroma * boost), target, minimumRatio, lighter, start, contrast });
  return {
    ...finish(
      targets.map((target, step) => ({ step, color: solve(tone, target) })),
      companionTones(tone).flatMap((companion) => [targets[1], targets[4]].map((target) => solve(companion, target))),
    ),
    ...(alphaTooLow ? { alphaTooLow } : {}),
  };
}

function solveForContrast({ hue, chroma, target, minimumRatio, lighter, start, contrast }: {
  hue: number; chroma: number; target: number; minimumRatio: number; lighter: boolean; start: number; contrast: (hex: string) => number;
}) {
  // `near`는 바탕과 같은 명도, `far`는 흰색/검정이다. 그 사이에서는 멀어질수록 대비가 커지므로 목표를 넘는 가장 가까운 명도를 찾는다.
  let near = start;
  let far = lighter ? 1 : 0;
  for (let index = 0; index < 14; index += 1) {
    const middle = (near + far) / 2;
    const hex = oklchToHex({ lightness: middle, chroma, hue });
    if (contrast(hex) >= target) far = middle; else near = middle;
  }
  const solved = oklchToHex({ lightness: far, chroma, hue });
  return contrast(solved) >= minimumRatio ? solved : lighter ? "#FFFFFF" : "#000000";
}

/** 투명한 바탕은 대비 계산과 같이 흰 화면 위에 놓인 색으로 본다. */
function opaqueOver(value: string) {
  return mixThemeColors("#FFFFFF", themeColorRgbHex(value), (parseThemeColor(value)?.alpha ?? 1));
}

/** 모든 계열의 말풍선 바탕 후보 중 지금 글자색이 읽히는 것. 글자가 밝으면 어두운 바탕을 준다. */
export function recommendBubbleFills(textColor: string): { color: string; label: string }[] {
  const text = themeColorRgbHex(textColor);
  const dark = themeColorContrast("#000000", text) > themeColorContrast("#FFFFFF", text);
  return presetFamilies.flatMap(({ id, label }) => {
    const { primary } = recommendSurfaceColors(resolvePaletteTone(id, text), dark);
    const color = primary[2].color;
    return themeColorContrast(text, color) >= minimumTextContrast ? [{ color, label }] : [];
  });
}

/** 색상 피커에 항상 보이는 기본 파스텔. 추천 색과 같은 계열표에서 만든다. */
export const pastelSwatches: readonly { color: string; label: string }[] = (() => {
  const pick = (id: PaletteFamilyId, step: number) => recommendSurfaceColors(resolvePaletteTone(id, "#000000"), false).primary[step].color;
  const chromatic = presetFamilies.filter((family) => family.chroma > 0);
  return [
    ...chromatic.map(({ id, label }) => ({ color: pick(id, 2), label })),
    { color: pick("pink", 5), label: "진한 핑크" }, { color: pick("sky", 5), label: "진한 스카이" },
    { color: "#FFFFFF", label: "흰색" }, { color: "#8C8C94", label: "회색" }, { color: "#222228", label: "먹색" },
  ];
})();

function finish(primary: PaletteSwatch[], companion: string[]): PaletteRecommendation {
  const kept: string[] = [];
  const distinct = (color: string) => {
    if (kept.some((other) => oklabDistance(color, other) < 0.02)) return false;
    kept.push(color);
    return true;
  };
  return {
    primary: primary.filter(({ color }) => distinct(color)),
    companion: companion.filter(distinct).map((color, step) => ({ color, step })),
  };
}

// --- OKLab 변환 (Björn Ottosson) ---

export function themeColorToOklch(value: string): Oklch | null {
  const lab = toOklab(value);
  if (!lab) return null;
  const [lightness, a, b] = lab;
  return { lightness, chroma: Math.hypot(a, b), hue: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

/** sRGB로 표현할 수 없으면 명도와 색상각을 지키고 채도만 줄인다. */
export function oklchToHex({ lightness, chroma, hue }: Oklch): string {
  let rgb = toLinearRgb(lightness, chroma, hue);
  if (!inGamut(rgb)) {
    let low = 0;
    let high = chroma;
    for (let index = 0; index < 16; index += 1) {
      const middle = (low + high) / 2;
      if (inGamut(toLinearRgb(lightness, middle, hue))) low = middle; else high = middle;
    }
    rgb = toLinearRgb(lightness, low, hue);
  }
  return `#${rgb.map((channel) => Math.round(encodeSrgb(clamp(channel, 0, 1)) * 255).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function oklabDistance(first: string, second: string) {
  const a = toOklab(first)!;
  const b = toOklab(second)!;
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function toOklab(value: string): [number, number, number] | null {
  const parsed = parseThemeColor(value);
  if (!parsed) return null;
  const [r, g, b] = [parsed.red, parsed.green, parsed.blue].map((channel) => decodeSrgb(channel / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function toLinearRgb(lightness: number, chroma: number, hue: number): number[] {
  const angle = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(angle);
  const b = chroma * Math.sin(angle);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function inGamut(rgb: number[]) { return rgb.every((channel) => channel >= -0.0001 && channel <= 1.0001); }
function decodeSrgb(value: number) { return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; }
function encodeSrgb(value: number) { return value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055; }
function clamp(value: number, minimum: number, maximum: number) { return Math.max(minimum, Math.min(maximum, value)); }

