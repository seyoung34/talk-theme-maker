import { getBubbleVariantGeometry, getBubbleTextColorForFill } from "@/lib/theme/bubbleBuilder/geometry";
import type { BubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder/types";

export type BubbleBodyStyle = { fill?: string; borderColor?: string; borderWidth?: number };
export type BubbleBodyStyleField = keyof BubbleBodyStyle;
export const bubbleBodyRoles = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const;
export type BubbleBodyRole = (typeof bubbleBodyRoles)[number];
export function isBubbleBodyRole(role: string): role is BubbleBodyRole {
  return (bubbleBodyRoles as readonly string[]).includes(role);
}
export type BubbleBodyStyleMap = Partial<Record<"me" | "you" | BubbleBodyRole, BubbleBodyStyle>>;
export type MixedBodyStyleFields = Record<BubbleBodyStyleField, boolean>;
export function resolveBodyStyle(style: BubbleBodyStyleMap | undefined, role: BubbleBodyRole): BubbleBodyStyle | undefined {
  const side = role.startsWith("bubble_me_") ? "me" : "you";
  return style ? { ...style[side], ...style[role] } : undefined;
}
export function normalizeBodyColor(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) return;
  return (value.length === 4 ? "#" + [...value.slice(1)].map(c => c + c).join("") : value).toUpperCase();
}
export function sanitizeBodyStyle(value: unknown): BubbleBodyStyle | undefined {
  if (!value || typeof value !== "object") return;
  const raw = value as BubbleBodyStyle;
  const fill = normalizeBodyColor(raw.fill), borderColor = normalizeBodyColor(raw.borderColor);
  const borderWidth = typeof raw.borderWidth === "number" && Number.isFinite(raw.borderWidth) ? Math.max(0, Math.min(6, raw.borderWidth)) : undefined;
  const result = { ...(fill ? { fill } : {}), ...(borderColor ? { borderColor } : {}), ...(borderWidth !== undefined ? { borderWidth } : {}) };
  return Object.keys(result).length ? result : undefined;
}
export function sanitizeBodyStyleMap(value: unknown): BubbleBodyStyleMap | undefined {
  if (!value || typeof value !== "object") return;
  const raw = value as BubbleBodyStyleMap;
  const result: BubbleBodyStyleMap = {};
  for (const key of ["me", "you", ...bubbleBodyRoles] as const) {
    const style = sanitizeBodyStyle(raw[key]);
    if (style) result[key] = style;
  }
  return Object.keys(result).length ? result : undefined;
}
export function bubbleTextContrast(fill: string, text: string): number {
  const luminance = (hex: string) => {
    const color = normalizeBodyColor(hex);
    if (!color) return 0;
    const channels = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const a = luminance(fill), b = luminance(text);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
export const hasBubbleContrastWarning = (fill: string, text: string) => bubbleTextContrast(fill, text) < 4.5;
export function applyBodyStyleToDesignSpec(spec: BubbleFamilyDesignSpec, value?: BubbleBodyStyle): BubbleFamilyDesignSpec {
  const style = sanitizeBodyStyle(value);
  if (!style) return spec;
  let borderWidth = style.borderWidth;
  if (borderWidth !== undefined) {
    const room = (["first", "group"] as const).map(variant => {
      const { body, canvas } = getBubbleVariantGeometry(spec.design, variant);
      return Math.max(0, 2 * Math.min(body.x, body.y, canvas.width - body.x - body.width, canvas.height - body.y - body.height));
    });
    borderWidth = Math.min(borderWidth, ...room);
  }
  return { ...spec, design: { ...spec.design, ...style, ...(borderWidth !== undefined ? { borderWidth } : {}), ...(style.fill ? { textColor: getBubbleTextColorForFill(style.fill), syncTextColorOnApply: true } : {}) } };
}
export function getMixedBodyStyleFields(
  designs: Partial<Record<BubbleBodyRole, BubbleFamilyDesignSpec>>,
  style: BubbleBodyStyleMap | undefined,
  roles: readonly BubbleBodyRole[],
): MixedBodyStyleFields {
  const effective = roles
    .map(role => {
      const spec = designs[role];
      return spec ? applyBodyStyleToDesignSpec(spec, resolveBodyStyle(style, role)).design : undefined;
    })
    .filter((item): item is NonNullable<typeof item> => item !== undefined);
  if (effective.length <= 1) return { fill: false, borderColor: false, borderWidth: false };
  const first = effective[0];
  const firstFill = normalizeBodyColor(first.fill) ?? first.fill;
  const firstBorderColor = normalizeBodyColor(first.borderColor) ?? first.borderColor;
  return {
    fill: effective.some(d => (normalizeBodyColor(d.fill) ?? d.fill) !== firstFill),
    borderColor: effective.some(d => (normalizeBodyColor(d.borderColor) ?? d.borderColor) !== firstBorderColor),
    borderWidth: effective.some(d => d.borderWidth !== first.borderWidth),
  };
}
export function applyBodyStylePatchForRoles(
  baseStyle: BubbleBodyStyleMap | undefined,
  roles: readonly BubbleBodyRole[],
  draftPatch: BubbleBodyStyle,
  touchedFields: ReadonlySet<BubbleBodyStyleField>,
): BubbleBodyStyleMap {
  const next: BubbleBodyStyleMap = { ...baseStyle };
  const filtered: BubbleBodyStyle = {};
  if (touchedFields.has("fill") && draftPatch.fill !== undefined) filtered.fill = draftPatch.fill;
  if (touchedFields.has("borderColor") && draftPatch.borderColor !== undefined) filtered.borderColor = draftPatch.borderColor;
  if (touchedFields.has("borderWidth") && draftPatch.borderWidth !== undefined) filtered.borderWidth = draftPatch.borderWidth;
  if (!Object.keys(filtered).length) return next;
  for (const role of roles) {
    next[role] = { ...next[role], ...filtered };
  }
  return next;
}
