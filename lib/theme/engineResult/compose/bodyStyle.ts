import { getBubbleVariantGeometry, getBubbleTextColorForFill } from "@/lib/theme/bubbleBuilder/geometry";
import type { BubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder/types";

export type BubbleBodyStyle = { fill?: string; borderColor?: string; borderWidth?: number };
export type BubbleBodyStyleMap = { me?: BubbleBodyStyle; you?: BubbleBodyStyle };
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
  const me = sanitizeBodyStyle(raw.me), you = sanitizeBodyStyle(raw.you);
  return me || you ? { ...(me ? { me } : {}), ...(you ? { you } : {}) } : undefined;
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
