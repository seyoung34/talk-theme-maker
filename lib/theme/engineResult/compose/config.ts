import {
  bubbleBodyScaleRange,
  bubbleCanvasSizeRange,
  createBubbleDecorationLayer,
  createBubbleFamilyDesignSpec,
  getBubbleTextColorForFill,
  type BubbleFamilyDesignSpec,
  type BubbleShapePreset,
} from "@/lib/theme/bubbleBuilder";
import type { ArchetypeId, BubbleSide } from "./types";

export type BuilderPreset = BubbleShapePreset;
export const builderPresets: readonly BuilderPreset[] = ["square", "rounded", "capsule", "circle"];
export const builderRanges = { bodyScale: bubbleBodyScaleRange, canvasSize: bubbleCanvasSizeRange } as const;

export type BuilderDecoration = { offsetX: number; offsetY: number; scale: number; flipX: boolean };

/** Independently positioned artwork for first and/or continuation variants. */
export type BuilderPart = BuilderDecoration & {
  id: string;
  placement: "front" | "behind";
  variants: ("first" | "group")[];
  file?: File | null;
  /** Same-origin PNG URL, resolved by generateBubbleSet in the browser. */
  sourceUrl?: string;
  /** A part drawn by code in the browser (no image file), in body colors. */
  drawn?: { kind: "thought-dots"; fill: string; stroke: string };
};

/** Plain, serializable editor state for one side (the decoration file is held beside it). */
export type BuilderSideConfig = {
  preset: BuilderPreset;
  fill: string;
  borderColor: string;
  borderWidth: number;
  radius: number;
  bodyScale: number;
  /**
   * v2-ext body size in px (@3x). When set it replaces the preset width x bodyScale (and height) for first and
   * continuation bodies alike. The app's own builder ignores these fields and falls back to bodyScale.
   */
  bodyWidth?: number;
  bodyHeight?: number;
  canvasWidth: number;
  canvasHeight: number;
  decoration: BuilderDecoration;
  decorationFile: File | null;
  /** Draw the main decoration in front of the body or behind it (peeking out). */
  placement: "front" | "behind";
  /** Small accent for continuation (`group`) bubbles only. */
  accent: BuilderDecoration;
  accentFile: File | null;
  /** Optional independent caps, paws or connector artwork. */
  parts?: BuilderPart[];
  /** Unset on a side that has no character at all (partner "body-only"). */
  archetype?: ArchetypeId;
  /**
   * Preferred stretch point as fractions of the body (0..1, from its top-left), for the stretch solver to start from.
   * Unset means the body centre. Not applied by toDesignSpec.
   */
  stretchBias?: { x: number; y: number };
};

export function defaultSideConfig(side: BubbleSide): BuilderSideConfig {
  const base = createBubbleFamilyDesignSpec(side).design;
  return {
    preset: base.preset,
    fill: side === "me" ? "#F8B4C8" : "#FFFFFF",
    borderColor: side === "me" ? "#C2557A" : base.borderColor,
    borderWidth: base.borderWidth,
    radius: base.radius,
    bodyScale: 1,
    canvasWidth: 250,
    canvasHeight: 230,
    // me: above-left of the body; you: same spot, mirrored.
    decoration: { offsetX: -50, offsetY: -64, scale: 1.2, flipX: side === "you" },
    decorationFile: null,
    placement: "front",
    // me: near the top-right corner of the (shorter) continuation body; you: mirrored.
    accent: { offsetX: side === "me" ? 36 : -36, offsetY: -30, scale: 0.5, flipX: side === "you" },
    accentFile: null,
  };
}

export function decorationLayerId(side: BubbleSide): string {
  return `builder-deco-${side}`;
}

export function accentLayerId(side: BubbleSide): string {
  return `builder-accent-${side}`;
}

/** Start from talktheme's own spec factory, then apply the editor state on top. */
export function toDesignSpec(side: BubbleSide, config: BuilderSideConfig): BubbleFamilyDesignSpec {
  const spec = createBubbleFamilyDesignSpec(side);
  const layer = { ...createBubbleDecorationLayer(decorationLayerId(side), config.decorationFile?.name), ...config.decoration, placement: config.placement };
  const parts = (config.parts ?? []).map((part) => ({ ...createBubbleDecorationLayer(`builder-part-${side}-${part.id}`, part.file?.name), offsetX: part.offsetX, offsetY: part.offsetY, scale: part.scale, flipX: part.flipX, placement: part.placement }));
  const accent = { ...createBubbleDecorationLayer(accentLayerId(side), config.accentFile?.name), ...config.accent };
  return {
    ...spec,
    familyId: `builder-${side}`,
    design: {
      ...spec.design,
      preset: config.preset,
      radius: config.radius,
      fill: config.fill,
      borderColor: config.borderColor,
      borderWidth: config.borderWidth,
      textColor: getBubbleTextColorForFill(config.fill),
      bodyScale: config.bodyScale,
      ...(config.bodyWidth !== undefined ? { bodyWidth: config.bodyWidth } : {}),
      ...(config.bodyHeight !== undefined ? { bodyHeight: config.bodyHeight } : {}),
      canvasWidth: config.canvasWidth,
      canvasHeight: config.canvasHeight,
      decorations: [...(config.decorationFile ? [layer] : []), ...parts.filter((_, i) => config.parts![i].variants.includes("first"))],
      // Continuation bubbles carry only the accent; without one they stay undecorated, as before.
      ...((config.accentFile || config.parts?.some((part) => part.variants.includes("group"))) ? { variants: { group: { decorations: [...(config.accentFile ? [accent] : []), ...parts.filter((_, i) => config.parts![i].variants.includes("group"))] } } } : {}),
    },
  };
}
