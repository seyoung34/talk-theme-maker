import { describe, expect, it } from "vitest";
import { createBubbleFamilyDesignSpec, getBubbleVariantGeometry } from "@/lib/theme/bubbleBuilder";

// v2-ext geometry overrides (pure; the render side needs a DOM).
describe("talktheme v2-ext variant geometry", () => {
  const base = createBubbleFamilyDesignSpec("me").design;

  it("is unchanged when no variants are set", () => {
    const geometry = getBubbleVariantGeometry(base, "first");
    expect(geometry.stretch).toEqual({ x: Math.floor(geometry.body.x + geometry.body.width / 2), y: Math.floor(geometry.body.y + geometry.body.height / 2) });
    expect(getBubbleVariantGeometry({ ...base, variants: {} }, "first")).toEqual(geometry);
  });

  it("uses a stretch override clamped inside the body, only for that variant", () => {
    const design = { ...base, variants: { first: { stretch: { x: 0, y: 9999 } } } };
    const first = getBubbleVariantGeometry(design, "first");
    expect(first.stretch).toEqual({ x: first.body.x, y: first.body.y + first.body.height - 1 });
    expect(getBubbleVariantGeometry(design, "group")).toEqual(getBubbleVariantGeometry(base, "group"));
  });

  it("derives content from insets with the 24px minimum", () => {
    const design = { ...base, variants: { first: { contentInsets: { top: 70, left: 90, right: 80, bottom: 60 } } } };
    const g = getBubbleVariantGeometry(design, "first");
    expect(g.content).toEqual({ x: 90, y: 70, width: g.canvas.width - 170, height: g.canvas.height - 130 });
    const tight = getBubbleVariantGeometry({ ...base, variants: { first: { contentInsets: { top: 0, left: 120, right: 120, bottom: 0 } } } }, "first");
    expect(tight.content.width).toBe(24);
  });
});
