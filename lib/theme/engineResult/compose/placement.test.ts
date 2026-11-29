import { describe, expect, it } from "vitest";
import { createArchetypeConfigs } from "./archetypes";
import { drawnSize, scaleForHeight, visibleSize } from "./placement";

const box = { width: 1060, height: 1090 };

describe("scaleForHeight on opaque bounds", () => {
  it("is unchanged without content", () => {
    expect(scaleForHeight(box, 100)).toBeCloseTo(100 / drawnSize(1, box).height, 3);
  });

  it("sizes the visible character, not the file box", () => {
    const content = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
    const size = { ...box, content };
    const scale = scaleForHeight(size, 100);
    expect(visibleSize(scale, size).height).toBeCloseTo(100, 0);
    // The file box is 1 / 0.8 larger than the visible part.
    expect(drawnSize(scale, size).height).toBeCloseTo(125, 0);
    expect(scale).toBeGreaterThan(scaleForHeight(box, 100));
  });

  it("applies the width cap to the visible width", () => {
    const size = { width: 1000, height: 1000, content: { x: 0.2, y: 0, width: 0.6, height: 1 } };
    const scale = scaleForHeight(size, 200, 60);
    expect(visibleSize(scale, size).width).toBeCloseTo(60, 0);
  });

  it("ignores a degenerate content box", () => {
    const size = { ...box, content: { x: 0, y: 0, width: 0.01, height: 0.01 } };
    expect(scaleForHeight(size, 100)).toBe(scaleForHeight(box, 100));
  });
});

describe("corner companion presence on opaque bounds", () => {
  it("gives the visible character the width cap and the target height", () => {
    const plain = createArchetypeConfigs("corner-companion", { characterSize: box });
    const trimmed = createArchetypeConfigs("corner-companion", { characterSize: { ...box, content: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 } } });
    expect(trimmed.me.decoration!.scale).toBeGreaterThan(plain.me.decoration!.scale);
    const visible = visibleSize(trimmed.me.decoration!.scale, { ...box, content: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 } });
    // Body 70 x 70: width cap 2.1W = 147 binds first for a near-square character.
    expect(visible.width).toBeLessThanOrEqual(147.5);
    expect(visible.height).toBeLessThanOrEqual(2.2 * 70 + 0.5);
  });
});
