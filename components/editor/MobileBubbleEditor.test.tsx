import { describe, expect, it } from "vitest";
import { getBubbleEditorFitScale, stepBubbleGeometry } from "@/components/editor/MobileBubbleEditor";

describe("pixel steps", () => {
  const geometry = { stretch: { x: 40, y: 30 }, contentInsets: { left: 10, right: 12, top: 8, bottom: 9 } };
  it("changes exactly one pixel without mutating the source", () => {
    const next = stepBubbleGeometry(geometry, "contentInsets", "left", 1, 100, 80, false);
    expect(next.contentInsets.left).toBe(11);
    expect(geometry.contentInsets.left).toBe(10);
    expect(next.stretch).toEqual(geometry.stretch);
  });
  it("edits the displayed side when flipped", () => {
    expect(stepBubbleGeometry(geometry, "contentInsets", "left", 1, 100, 80, true).contentInsets.right).toBe(13);
    expect(stepBubbleGeometry(geometry, "stretch", "x", 1, 100, 80, true).stretch.x).toBe(39);
  });
  it("clamps at the artwork boundary", () => {
    expect(stepBubbleGeometry(geometry, "contentInsets", "left", -100, 100, 80, false).contentInsets.left).toBe(0);
  });
});

describe("MobileBubbleEditor fit scale", () => {
  it("fits a small artwork into the measured desktop stage", () => {
    expect(getBubbleEditorFitScale(501, 371, 121, 87)).toBeCloseTo((371 - 64) / 87);
  });

  it("does not calculate a scale before the stage has been measured", () => {
    expect(getBubbleEditorFitScale(0, 0, 121, 87)).toBe(1);
  });

  it("shrinks artwork that is larger than the available stage", () => {
    expect(getBubbleEditorFitScale(300, 300, 1200, 600)).toBeCloseTo((300 - 64) / 1200);
  });
});
