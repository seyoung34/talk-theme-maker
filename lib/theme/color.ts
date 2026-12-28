export type ParsedThemeColor = {
  red: number;
  green: number;
  blue: number;
  alpha: number;
  hasExplicitAlpha: boolean;
};

export function parseThemeColor(value: string): ParsedThemeColor | null {
  const normalized = value.trim().replace(/^#/, "");
  if (!/^(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(normalized)) return null;
  const hasExplicitAlpha = normalized.length === 8;
  const offset = hasExplicitAlpha ? 2 : 0;
  return {
    alpha: hasExplicitAlpha ? Number.parseInt(normalized.slice(0, 2), 16) / 255 : 1,
    red: Number.parseInt(normalized.slice(offset, offset + 2), 16),
    green: Number.parseInt(normalized.slice(offset + 2, offset + 4), 16),
    blue: Number.parseInt(normalized.slice(offset + 4, offset + 6), 16),
    hasExplicitAlpha,
  };
}

export function normalizeThemeColor(value: string) {
  const parsed = parseThemeColor(value);
  return parsed ? formatThemeColor(parsed, parsed.hasExplicitAlpha) : null;
}

export function formatThemeColor(color: ParsedThemeColor, includeAlpha = color.hasExplicitAlpha) {
  const rgb = [color.red, color.green, color.blue].map(toHexByte).join("");
  return `#${includeAlpha ? toHexByte(color.alpha * 255) : ""}${rgb}`;
}

export function themeColorToCss(value: string) {
  const parsed = parseThemeColor(value);
  if (!parsed) return value;
  if (parsed.alpha <= 0) return "transparent";
  if (parsed.alpha >= 1) return formatThemeColor(parsed, false);
  return `rgb(${parsed.red} ${parsed.green} ${parsed.blue} / ${parsed.alpha.toFixed(3)})`;
}

export function themeColorRgbHex(value: string, fallback = "#000000") {
  const parsed = parseThemeColor(value);
  return parsed ? formatThemeColor(parsed, false) : fallback;
}

/**
 * 표준 CSS 8자리 hex(`#RRGGBBAA`, 알파 마지막)로 직렬화한다.
 *
 * 내부 저장 포맷은 Android 관례인 `AARRGGBB`(알파 먼저)다. iOS `TabBarStyle-Main`의
 * `background-color`처럼 8자리 hex를 파서가 직접 받는 극히 드문 자리는 CSS Color Level 4
 * 스펙과 실기기 관찰 색상이 가리키는 순서, 즉 알파가 마지막인 `RRGGBBAA`를 써야 한다.
 *
 * 파싱 쪽(`parseThemeColor`)과 나머지 내부 로직은 그대로 `AARRGGBB`를 쓴다 — 이 함수는
 * "문자열을 그대로 결과 CSS 텍스트에 박아 넣는" 마지막 지점에서만 골라 써야 하고, 다시
 * 파싱하거나 미리보기 CSS로 되먹임하면 안 된다.
 */
export function themeColorToCssHex(value: string) {
  const parsed = parseThemeColor(value);
  if (!parsed) return value;
  const rgb = [parsed.red, parsed.green, parsed.blue].map(toHexByte).join("");
  return `#${rgb}${parsed.hasExplicitAlpha ? toHexByte(parsed.alpha * 255) : ""}`;
}

export function themeColorAlphaPercent(value: string) {
  const parsed = parseThemeColor(value);
  return parsed ? Math.round(parsed.alpha * 100) : 100;
}

export function setThemeColorRgb(value: string, rgbHex: string) {
  const current = parseThemeColor(value);
  const rgb = parseThemeColor(rgbHex);
  if (!rgb) return value;
  return formatThemeColor({ ...rgb, alpha: current?.alpha ?? 1, hasExplicitAlpha: current?.hasExplicitAlpha ?? false }, current?.hasExplicitAlpha ?? false);
}

export function setThemeColorAlpha(value: string, percent: number) {
  const parsed = parseThemeColor(value);
  if (!parsed) return value;
  return formatThemeColor({ ...parsed, alpha: clamp(percent, 0, 100) / 100, hasExplicitAlpha: true }, true);
}

export function withThemeColorAlpha(value: string, alpha: number) {
  const parsed = parseThemeColor(value);
  if (!parsed) return value;
  return formatThemeColor({ ...parsed, alpha: clamp(alpha, 0, 1), hasExplicitAlpha: true }, true);
}

export function mixThemeColors(first: string, second: string, amount: number) {
  const left = parseThemeColor(first);
  const right = parseThemeColor(second);
  if (!left || !right) return first;
  const ratio = clamp(amount, 0, 1);
  return formatThemeColor({
    red: Math.round(left.red + (right.red - left.red) * ratio),
    green: Math.round(left.green + (right.green - left.green) * ratio),
    blue: Math.round(left.blue + (right.blue - left.blue) * ratio),
    alpha: 1,
    hasExplicitAlpha: false,
  }, false);
}

export function adjustThemeColor(value: string, amount: number) {
  return mixThemeColors(value, amount >= 0 ? "#FFFFFF" : "#000000", Math.abs(amount));
}

export function themeColorContrast(foreground: string, background: string) {
  const first = compositeOver(foreground, background);
  const second = compositeOver(background, "#FFFFFF");
  if (!first || !second) return 1;
  const firstLuminance = relativeLuminance(first);
  const secondLuminance = relativeLuminance(second);
  return (Math.max(firstLuminance, secondLuminance) + 0.05) / (Math.min(firstLuminance, secondLuminance) + 0.05);
}

export function readableThemeForeground(background: string, minimumRatio = 4.5) {
  const dark = "#1F2937";
  const light = "#FFFFFF";
  const darkRatio = themeColorContrast(dark, background);
  const lightRatio = themeColorContrast(light, background);
  if (darkRatio >= minimumRatio || darkRatio >= lightRatio) return dark;
  return light;
}

export function mutedThemeForeground(background: string, minimumRatio = 3, foreground = readableThemeForeground(background, 4.5), amounts: readonly number[] = [0.65, 0.75, 0.85, 0.95]) {
  // 보조 텍스트라도 작은 글씨로 표시되므로, 첫 후보를 너무 배경에 가깝게 두지 않는다.
  // 특히 어두운 배경에서 기존 0.55 혼합값은 대비는 통과해도 회색이 지나치게 어둡게 보였다.
  for (const amount of amounts) {
    const candidate = mixThemeColors(background, foreground, amount);
    if (themeColorContrast(candidate, background) >= minimumRatio) return candidate;
  }
  return foreground;
}

export function ensureThemeColorContrast(color: string, background: string, minimumRatio = 3) {
  if (themeColorContrast(color, background) >= minimumRatio) return themeColorRgbHex(color);
  const foreground = readableThemeForeground(background, minimumRatio);
  for (const amount of [0.2, 0.35, 0.5, 0.65]) {
    const candidate = mixThemeColors(color, foreground, amount);
    if (themeColorContrast(candidate, background) >= minimumRatio) return candidate;
  }
  return foreground;
}

/**
 * 여러 바탕 위에서 모두 읽히는 글자색. 그림 위 글자처럼 바탕이 한 색이 아닌 자리에 쓴다. 첫 바탕이 대표색이다.
 *
 * `ink`가 있으면 그 색조를 먼저 쓰고, 안 읽히면 가장 적게 어둡거나 밝게 한 값을 쓴다. 검정과 흰색 중 하나는
 * 어떤 단색 위에서도 4.5:1을 넘으므로 대표색 위에서는 항상 읽힌다. 명암이 큰 그림이라 모두 만족하는 색이 없으면
 * 대표색 기준을 지키는 색 중 가장 나쁜 자리가 가장 나은 것을 고른다. 읽을 수 없는 바탕색은 빼고 보며, 남는 것이 없으면
 * 기본 글자색을 돌려준다.
 */
export function readableThemeForegroundOn(backgrounds: readonly string[], ink?: string, minimumRatio = 4.5) {
  const surfaces = backgrounds.filter((background) => parseThemeColor(background));
  if (!surfaces.length) return "#1F2937";
  const tones = ink ? [themeColorRgbHex(ink), ...inkShiftAmounts.flatMap((amount) => [mixThemeColors(ink, "#000000", amount), mixThemeColors(ink, "#FFFFFF", amount)])] : [];
  const candidates = [...tones, "#1F2937", "#FFFFFF", "#000000"];
  const worst = (color: string) => Math.min(...surfaces.map((surface) => themeColorContrast(color, surface)));
  const readable = candidates.find((color) => worst(color) >= minimumRatio);
  if (readable) return readable;
  return candidates
    .filter((color) => themeColorContrast(color, surfaces[0]) >= minimumRatio)
    .reduce((best, color) => (worst(color) > worst(best) ? color : best), readableThemeForeground(surfaces[0], minimumRatio));
}

const inkShiftAmounts = Array.from({ length: 18 }, (_, index) => (index + 1) * 0.05);

/**
 * 색조를 지키면서 최소 대비까지만 어둡거나 밝게 한다. `ensureThemeColorContrast`는 남색빛 글자색과 섞어 노랑·분홍이
 * 회색으로 탁해지므로, AI가 고른 강조색처럼 색조가 중요한 값에 쓴다. 순검정·순흰색과 섞으면 색조가 그대로 남는다.
 */
export function ensureThemeHueContrast(color: string, background: string, minimumRatio = 3) {
  for (const amount of [0, ...inkShiftAmounts]) {
    const readable = ["#000000", "#FFFFFF"].map((pole) => mixThemeColors(color, pole, amount)).find((candidate) => themeColorContrast(candidate, background) >= minimumRatio);
    if (readable) return readable;
  }
  return ensureThemeColorContrast(color, background, minimumRatio);
}

function compositeOver(foreground: string, background: string) {
  const front = parseThemeColor(foreground);
  const back = parseThemeColor(background);
  if (!front || !back) return null;
  const alpha = front.alpha + back.alpha * (1 - front.alpha);
  if (alpha <= 0) return { ...front, alpha: 0 };
  return {
    red: Math.round((front.red * front.alpha + back.red * back.alpha * (1 - front.alpha)) / alpha),
    green: Math.round((front.green * front.alpha + back.green * back.alpha * (1 - front.alpha)) / alpha),
    blue: Math.round((front.blue * front.alpha + back.blue * back.alpha * (1 - front.alpha)) / alpha),
    alpha,
    hasExplicitAlpha: alpha < 1,
  };
}

function relativeLuminance(color: ParsedThemeColor) {
  const channels = [color.red, color.green, color.blue]
    .map((channel) => channel / 255)
    .map((channel) => channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function toHexByte(value: number) {
  return Math.round(clamp(value, 0, 255)).toString(16).padStart(2, "0").toUpperCase();
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}
