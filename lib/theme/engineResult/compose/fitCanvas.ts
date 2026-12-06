import {
  bubbleCanvasSizeRange,
  getBubbleDecorationContentRect,
  getBubbleVariantGeometry,
  type BubbleBuilderVariant,
  type BubbleDecorationContentBox,
  type BubbleDecorationLayer,
  type BubbleFamilyDesignSpec,
  type BubbleSideDesignSpec,
} from "@/lib/theme/bubbleBuilder";

/** Natural size of a decoration source image plus its measured opaque box (0..1). */
export type DecorationSourceInfo = { width: number; height: number; content?: BubbleDecorationContentBox };

export type FitRect = { x: number; y: number; width: number; height: number };

export type FitCanvasInput = {
  spec: BubbleFamilyDesignSpec;
  /** Layers that are actually drawn per variant (the caller knows which variant gets which layers). */
  layers: Record<BubbleBuilderVariant, readonly BubbleDecorationLayer[]>;
  /** Source info by layer id. A layer without info is treated as not drawn. */
  sources: Readonly<Record<string, DecorationSourceInfo | undefined>>;
  /** Transparent margin kept around the union box. Default 8. */
  padding?: number;
};

export type FitCanvasResult = {
  spec: BubbleFamilyDesignSpec;
  before: { width: number; height: number };
  after: { width: number; height: number };
  /** Integer shift applied to the body offset and to every decoration offset (old content -> new canvas), in px. */
  shift: { x: number; y: number };
  /** Box (body incl. half border + visible decoration rects) per variant, in the OLD canvas coordinates. */
  boxes: Record<BubbleBuilderVariant, FitRect>;
  /** Union of all variant boxes, in the old canvas coordinates. */
  union: FitRect;
  /** Set when talktheme's canvas range kept the canvas from matching the box exactly. */
  clampedBy?: "min-canvas" | "max-canvas" | "mixed";
};

const variants: readonly BubbleBuilderVariant[] = ["first", "group"];

/**
 * Pure: shrink (or grow) the canvas to the union of the body and every visible decoration, plus padding.
 *
 * One canvas size is stored per side, but `first` and `group` have different body heights and may carry different
 * layers, so the canvas is fitted to the union of both variants' boxes (reported per variant in `boxes`).
 * Everything keeps its place relative to everything else: the body offset and all decoration offsets (main layers
 * and every variant override) move by the same shift, and `variants[*].stretch` / `contentInsets` are re-expressed
 * in the new canvas.
 */
export function fitCanvas(input: FitCanvasInput): FitCanvasResult {
  const { spec } = input;
  const padding = input.padding ?? 8;
  const design = spec.design;
  const geometry = {
    first: getBubbleVariantGeometry(design, "first"),
    group: getBubbleVariantGeometry(design, "group"),
  };
  const before = { ...geometry.first.canvas };

  const boxes = {} as Record<BubbleBuilderVariant, FitRect>;
  for (const variant of variants) {
    const g = geometry[variant];
    const half = Math.ceil(Math.max(0, design.borderWidth) / 2);
    let rect: Bounds = { left: g.body.x - half, top: g.body.y - half, right: g.body.x + g.body.width + half, bottom: g.body.y + g.body.height + half };
    for (const layer of input.layers[variant]) {
      const source = input.sources[layer.id];
      if (!source) continue;
      rect = unionBounds(rect, decorationBounds(layer, g.canvas, source));
    }
    boxes[variant] = toRect(rect);
  }
  const unionBox = toRect(unionBounds(toBounds(boxes.first), toBounds(boxes.group)));

  const need = { width: unionBox.width + padding * 2, height: unionBox.height + padding * 2 };
  const width = clampSize(need.width);
  const height = clampSize(need.height);
  const clamps = [width.clamp, height.clamp].filter((c): c is "min-canvas" | "max-canvas" => c !== undefined);
  const clampedBy = clamps.length === 0 ? undefined : clamps.every((c) => c === clamps[0]) ? clamps[0] : "mixed";

  // Centre the union box in the new canvas (exactly `padding` from each edge when nothing was clamped).
  const shift = {
    x: padding + Math.floor((width.value - need.width) / 2) - unionBox.x,
    y: padding + Math.floor((height.value - need.height) / 2) - unionBox.y,
  };
  const dW = width.value - before.width;
  const dH = height.value - before.height;

  // Body offset: the offset that moves the `first` body by exactly `shift` after talktheme's own centring/rounding.
  const refBody = geometry.first.body;
  const bodyOffsetX = refBody.x + shift.x - Math.round((width.value - refBody.width) / 2);
  const bodyOffsetY = refBody.y + shift.y - Math.round((height.value - refBody.height) / 2);

  const moveLayer = (layer: BubbleDecorationLayer): BubbleDecorationLayer => ({
    ...layer,
    offsetX: layer.offsetX + shift.x - dW / 2,
    offsetY: layer.offsetY + shift.y - dH / 2,
  });

  const nextDesign: BubbleSideDesignSpec = {
    ...design,
    canvasWidth: width.value,
    canvasHeight: height.value,
    bodyOffsetX,
    bodyOffsetY,
  };
  if (design.decorations) nextDesign.decorations = design.decorations.map(moveLayer);
  if (design.variants) {
    const moved: NonNullable<BubbleSideDesignSpec["variants"]> = {};
    for (const variant of variants) {
      const v = design.variants[variant];
      if (!v) continue;
      moved[variant] = {
        ...v,
        ...(v.stretch ? { stretch: { x: v.stretch.x + shift.x, y: v.stretch.y + shift.y } } : {}),
        ...(v.contentInsets
          ? {
              contentInsets: {
                top: v.contentInsets.top + shift.y,
                left: v.contentInsets.left + shift.x,
                right: v.contentInsets.right + dW - shift.x,
                bottom: v.contentInsets.bottom + dH - shift.y,
              },
            }
          : {}),
        ...(v.decorations ? { decorations: v.decorations.map(moveLayer) } : {}),
      };
    }
    nextDesign.variants = moved;
  }

  const result: FitCanvasResult = {
    spec: { ...spec, design: nextDesign },
    before,
    after: { width: width.value, height: height.value },
    shift,
    boxes,
    union: unionBox,
  };
  if (clampedBy) result.clampedBy = clampedBy;
  return result;
}

type Bounds = { left: number; top: number; right: number; bottom: number };

function toBounds(r: FitRect): Bounds {
  return { left: r.x, top: r.y, right: r.x + r.width, bottom: r.y + r.height };
}

/** Outward-rounded integer rect. */
function toRect(b: Bounds): FitRect {
  const x = Math.floor(b.left);
  const y = Math.floor(b.top);
  return { x, y, width: Math.ceil(b.right) - x, height: Math.ceil(b.bottom) - y };
}

function unionBounds(a: Bounds, b: Bounds): Bounds {
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}

/** Visible-picture bounds of a layer, including its rotation (talktheme rotates around the layer centre). */
function decorationBounds(layer: BubbleDecorationLayer, canvas: { width: number; height: number }, source: DecorationSourceInfo): Bounds {
  const rect = getBubbleDecorationContentRect(layer, canvas, source, source.content);
  const bounds = { left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height };
  if (!layer.rotation) return bounds;
  const cx = canvas.width / 2 + layer.offsetX;
  const cy = canvas.height / 2 + layer.offsetY;
  const rad = (layer.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners = [
    { x: bounds.left, y: bounds.top },
    { x: bounds.right, y: bounds.top },
    { x: bounds.right, y: bounds.bottom },
    { x: bounds.left, y: bounds.bottom },
  ].map((p) => ({ x: cx + (p.x - cx) * cos - (p.y - cy) * sin, y: cy + (p.x - cx) * sin + (p.y - cy) * cos }));
  return {
    left: Math.min(...corners.map((c) => c.x)),
    top: Math.min(...corners.map((c) => c.y)),
    right: Math.max(...corners.map((c) => c.x)),
    bottom: Math.max(...corners.map((c) => c.y)),
  };
}

function clampSize(value: number): { value: number; clamp?: "min-canvas" | "max-canvas" } {
  const { min, max } = bubbleCanvasSizeRange;
  if (value < min) return { value: min, clamp: "min-canvas" };
  if (value > max) return { value: max, clamp: "max-canvas" };
  return { value };
}

/** Fit each variant independently while preserving each body and decoration relationship. */
export function fitVariantCanvases(input: FitCanvasInput): Record<BubbleBuilderVariant, FitCanvasResult> {
  const measured = fitCanvas(input);
  const out = {} as Record<BubbleBuilderVariant, FitCanvasResult>;
  for (const variant of variants) {
    const old = getBubbleVariantGeometry(input.spec.design, variant);
    const box = measured.boxes[variant];
    const pad = input.padding ?? 8;
    const need = { width: box.width + pad * 2, height: box.height + pad * 2 };
    const after = { width: Math.max(24, Math.min(300, need.width)), height: Math.max(24, Math.min(300, need.height)) };
    const shift = { x: pad + Math.floor((after.width - need.width) / 2) - box.x, y: pad + Math.floor((after.height - need.height) / 2) - box.y };
    const dw = after.width - old.canvas.width, dh = after.height - old.canvas.height;
    const previous = input.spec.design.variants?.[variant];
    const moveLayer = (l: BubbleDecorationLayer): BubbleDecorationLayer => ({ ...l, offsetX: l.offsetX + shift.x - dw / 2, offsetY: l.offsetY + shift.y - dh / 2 });
    const override = {
      ...previous,
      canvasWidth: after.width, canvasHeight: after.height,
      bodyOffsetX: old.body.x + shift.x - Math.round((after.width - old.body.width) / 2),
      bodyOffsetY: old.body.y + shift.y - Math.round((after.height - old.body.height) / 2),
      decorations: input.layers[variant].map(moveLayer),
      ...(previous?.stretch ? { stretch: { x: previous.stretch.x + shift.x, y: previous.stretch.y + shift.y } } : {}),
      ...(previous?.contentInsets ? { contentInsets: { left: previous.contentInsets.left + shift.x, top: previous.contentInsets.top + shift.y, right: previous.contentInsets.right + dw - shift.x, bottom: previous.contentInsets.bottom + dh - shift.y } } : {}),
    };
    out[variant] = { ...measured, spec: { ...input.spec, design: { ...input.spec.design, variants: { ...input.spec.design.variants, [variant]: override } } }, before: old.canvas, after, shift, union: box, ...(need.width > 300 || need.height > 300 ? { clampedBy: "max-canvas" as const } : { clampedBy: undefined }) };
  }
  return alignOuterPadding(input.spec.design.side, out);
}

/**
 * KakaoTalk anchors a bubble canvas to the screen side it belongs to (me: canvas right edge at the right inset,
 * you: canvas left edge after the profile column; see `drawChat`). A first message whose character overhangs the body
 * on that outer side has its body inset from the canvas edge. A tight continuation canvas would put its body flush,
 * so the two bodies' outer edges would not line up. Reference themes keep the same outer padding on the continuation
 * canvas (operator tip, findings 2.3), so widen (or narrow) the group canvas on the outer side only until
 * `canvas outer edge - body outer edge` equals the first variant's. The inner side and vertical sizes are unchanged.
 */
function alignOuterPadding(
  side: BubbleSideDesignSpec["side"],
  fitted: Record<BubbleBuilderVariant, FitCanvasResult>,
): Record<BubbleBuilderVariant, FitCanvasResult> {
  const gFirst = getBubbleVariantGeometry(fitted.first.spec.design, "first");
  const gGroup = getBubbleVariantGeometry(fitted.group.spec.design, "group");
  const delta = outerPadding(gFirst, side) - outerPadding(gGroup, side);
  if (delta === 0) return fitted;
  const width = Math.max(24, Math.min(bubbleCanvasSizeRange.max, gGroup.canvas.width + delta));
  const dW = width - gGroup.canvas.width;
  if (dW === 0) return fitted;
  // Inner side stays put: for `me` (outer = right) the left edge is fixed, for `you` (outer = left) all content moves right by dW.
  const sx = side === "me" ? 0 : dW;
  const design = fitted.group.spec.design;
  const previous = design.variants!.group!;
  const moveLayer = (l: BubbleDecorationLayer): BubbleDecorationLayer => ({ ...l, offsetX: l.offsetX + sx - dW / 2 });
  const next = {
    ...previous,
    canvasWidth: width,
    bodyOffsetX: gGroup.body.x + sx - Math.round((width - gGroup.body.width) / 2),
    ...(previous.decorations ? { decorations: previous.decorations.map(moveLayer) } : {}),
    ...(previous.stretch ? { stretch: { x: previous.stretch.x + sx, y: previous.stretch.y } } : {}),
    ...(previous.contentInsets
      ? { contentInsets: { ...previous.contentInsets, left: previous.contentInsets.left + sx, right: previous.contentInsets.right + dW - sx } }
      : {}),
  };
  return {
    first: fitted.first,
    group: {
      ...fitted.group,
      spec: { ...fitted.group.spec, design: { ...design, variants: { ...design.variants, group: next } } },
      after: { width, height: fitted.group.after.height },
      shift: { x: fitted.group.shift.x + sx, y: fitted.group.shift.y },
      union: { ...fitted.group.union, x: fitted.group.union.x + sx },
    },
  };
}

/** Canvas outer edge minus body outer edge, on the side the app aligns the canvas to. */
export function outerPadding(g: { canvas: { width: number }; body: { x: number; width: number } }, side: BubbleSideDesignSpec["side"]): number {
  return side === "me" ? g.canvas.width - (g.body.x + g.body.width) : g.body.x;
}
