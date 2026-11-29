import { describe, expect, it } from "vitest";
import { bubbleCanvasSizeRange, createBubbleDecorationLayer, createBubbleFamilyDesignSpec, getBubbleDecorationContentRect, getBubbleVariantGeometry } from "@/lib/theme/bubbleBuilder";
import { fitCanvas } from "./fitCanvas";

const source = { width: 96, height: 96 };

function specWith(layerOverrides: Partial<ReturnType<typeof createBubbleDecorationLayer>> = {}, design: Record<string, unknown> = {}) {
  const spec = createBubbleFamilyDesignSpec("me");
  const layer = { ...createBubbleDecorationLayer("deco"), offsetX: -50, offsetY: -64, scale: 1.2, ...layerOverrides };
  return { ...spec, design: { ...spec.design, canvasWidth: 250, canvasHeight: 230, decorations: [layer], ...design } };
}

describe("fitCanvas", () => {
  it("shrinks the canvas around body + decoration with the default 8px padding", () => {
    const spec = specWith();
    const r = fitCanvas({ spec, layers: { first: spec.design.decorations!, group: [] }, sources: { deco: source } });
    const g = getBubbleVariantGeometry(r.spec.design, "first");
    const deco = getBubbleDecorationContentRect(r.spec.design.decorations![0]!, g.canvas, source);
    const left = Math.min(g.body.x - 2, deco.x);
    const top = Math.min(g.body.y - 2, deco.y);
    const right = Math.max(g.body.x + g.body.width + 2, deco.x + deco.width);
    const bottom = Math.max(g.body.y + g.body.height + 2, deco.y + deco.height);
    expect(r.after.width).toBeLessThan(250);
    expect(r.after.height).toBeLessThan(230);
    expect(left).toBeGreaterThanOrEqual(7);
    expect(top).toBeGreaterThanOrEqual(7);
    expect(g.canvas.width - right).toBeGreaterThanOrEqual(7);
    expect(g.canvas.height - bottom).toBeGreaterThanOrEqual(7);
    expect(r.clampedBy).toBeUndefined();
  });

  it("keeps body and decoration in the same relative position", () => {
    const spec = specWith({ rotation: 0 });
    const before = getBubbleVariantGeometry(spec.design, "first");
    const decoBefore = getBubbleDecorationContentRect(spec.design.decorations![0]!, before.canvas, source);
    const r = fitCanvas({ spec, layers: { first: spec.design.decorations!, group: [] }, sources: { deco: source }, padding: 12 });
    const after = getBubbleVariantGeometry(r.spec.design, "first");
    const decoAfter = getBubbleDecorationContentRect(r.spec.design.decorations![0]!, after.canvas, source);
    expect(decoAfter.x - after.body.x).toBeCloseTo(decoBefore.x - before.body.x, 6);
    expect(decoAfter.y - after.body.y).toBeCloseTo(decoBefore.y - before.body.y, 6);
    expect(after.body.width).toBe(before.body.width);
  });

  it("fits the union of first and group boxes and reports each box", () => {
    const spec = specWith();
    const accent = { ...createBubbleDecorationLayer("accent"), offsetX: 40, offsetY: 60, scale: 0.5 };
    const withAccent = { ...spec, design: { ...spec.design, variants: { group: { decorations: [accent] } } } };
    const r = fitCanvas({ spec: withAccent, layers: { first: spec.design.decorations!, group: [accent] }, sources: { deco: source, accent: source } });
    expect(r.boxes.group.y + r.boxes.group.height).toBeGreaterThan(r.boxes.first.y + r.boxes.first.height - 1);
    expect(r.union.height).toBeGreaterThan(r.boxes.first.height);
    const moved = r.spec.design.variants!.group!.decorations![0]!;
    expect(moved.offsetY - accent.offsetY).toBeCloseTo(r.shift.y - (r.after.height - 230) / 2, 6);
  });

  it("reports min-canvas when the box is smaller than the talktheme minimum", () => {
    const spec = specWith({}, { decorations: [] });
    const r = fitCanvas({ spec, layers: { first: [], group: [] }, sources: {} });
    expect(r.after.width).toBe(bubbleCanvasSizeRange.min);
    expect(r.clampedBy).toBe("min-canvas");
    const g = getBubbleVariantGeometry(r.spec.design, "first");
    expect(Math.abs(g.body.x + g.body.width / 2 - r.after.width / 2)).toBeLessThanOrEqual(1);
  });

  it("reports max-canvas when the artwork cannot fit", () => {
    const spec = specWith({ scale: 4, offsetX: -140 });
    const r = fitCanvas({ spec, layers: { first: spec.design.decorations!, group: [] }, sources: { deco: { width: 400, height: 400 } } });
    expect(r.after.width).toBe(bubbleCanvasSizeRange.max);
    expect(r.clampedBy === "max-canvas" || r.clampedBy === "mixed").toBe(true);
  });

  it("ignores layers without source info and shifts existing stretch and insets", () => {
    const spec = specWith();
    const withVariant = { ...spec, design: { ...spec.design, variants: { first: { stretch: { x: 100, y: 100 }, contentInsets: { top: 90, left: 90, right: 90, bottom: 80 } } } } };
    const r = fitCanvas({ spec: withVariant, layers: { first: spec.design.decorations!, group: [] }, sources: {} });
    const v = r.spec.design.variants!.first!;
    expect(v.stretch).toEqual({ x: 100 + r.shift.x, y: 100 + r.shift.y });
    const i = v.contentInsets!;
    expect(i.left + i.right).toBe(180 + (r.after.width - 250));
    expect(i.top + i.bottom).toBe(170 + (r.after.height - 230));
  });
});
