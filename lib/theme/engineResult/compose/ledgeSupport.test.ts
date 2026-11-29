import { describe, expect, it } from "vitest";
import { ledgeOverlap, ledgeSpec, placeOnLedge, supportProfileFromMask, type ImageSize } from "./placement";

const body = { width: 70, height: 70 };
const radius = 32;

type Rect = [x0: number, y0: number, x1: number, y1: number];

/** Synthetic RGBA mask from filled rectangles. */
function mask(width: number, height: number, rects: Rect[]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[(y * width + x) * 4 + 3] = 255;
  return { width, height, data };
}

function sizeOf(m: ReturnType<typeof mask>): ImageSize {
  let x0 = m.width, y0 = m.height, x1 = 0, y1 = 0;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.data[(y * m.width + x) * 4 + 3] > 16) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  return { width: m.width, height: m.height, content: { x: x0 / m.width, y: y0 / m.height, width: (x1 - x0) / m.width, height: (y1 - y0) / m.height }, support: supportProfileFromMask(m) };
}

// 200x240 sitting character: head 20..180 wide at the top, body 50..150, feet 70..130 at the bottom (y 210..240),
// a small low tail on the right (x 150..160, y 226..240) and a paw sticking out at the left (x 0..50, y 100..120).
const sitting = mask(200, 240, [[20, 0, 180, 90], [50, 90, 150, 210], [70, 210, 130, 240], [150, 226, 160, 240], [0, 100, 50, 120]]);
const sittingSize = sizeOf(sitting);

describe("placeOnLedge by support", () => {
  for (const sign of [1, -1] as const) {
    for (const flipX of [false, true]) {
      const name = `sign ${sign} flip ${flipX}`;
      const placed = placeOnLedge({ body, borderWidth: 3, radius, character: sittingSize, sign, flipX });
      const bare = placeOnLedge({ body, borderWidth: 3, radius, character: { ...sittingSize, support: undefined }, sign, flipX });
      it(`stands the support inside the outer corner half of the body (${name})`, () => {
        const s = placed.support!;
        expect(s).toBeDefined();
        const fromOuter = (body.width / 2) - sign * s.centre;
        expect(fromOuter).toBeGreaterThanOrEqual(0.15 * body.width - 0.01);
        expect(fromOuter).toBeLessThanOrEqual(0.35 * body.width + 0.01);
        expect(Math.abs(s.centre)).toBeLessThan(body.width / 2);
      });
      it(`puts the support bottom overlap px into the top surface (${name})`, () => {
        const s = placed.support!;
        const overlap = ledgeOverlap(3);
        expect(placed.visible.bottom).toBeCloseTo(s.surfaceY + overlap, 0);
        // The rounded corner makes the surface lower than the top edge.
        expect(s.surfaceY).toBeGreaterThanOrEqual(-body.height / 2);
        expect(placed.visible.bottom).toBeLessThanOrEqual(-body.height / 2 + overlap + radius);
      });
      it(`ignores the tail and the paw when finding the support (${name})`, () => {
        const s = placed.support!;
        // Feet are 60 of 200 file px wide; the tail (10 px) must not widen or move it.
        const drawnW = placed.visible.width / sittingSize.content!.width;
        expect(s.right - s.left).toBeGreaterThan(0.25 * drawnW);
        expect(s.right - s.left).toBeLessThan(0.4 * drawnW);
      });
      it(`stays inside the canvas ceiling (${name}; the advisory stretch check is superseded by the real solver in ledgeFit.test.ts)`, () => {
        expect(placed.canvas.width).toBeLessThanOrEqual(ledgeSpec.maxCanvas);
        expect(placed.canvas.height).toBeLessThanOrEqual(ledgeSpec.maxCanvas);
      });
      it(`overlaps the body only in the lowest strip (${name})`, () => {
        // Everything above the strip is above the body top edge.
        expect(placed.check.overlapHeight).toBeLessThanOrEqual(ledgeOverlap(3) + ledgeSpec.stripExtra + 0.01);
        // The bare fallback is the old box behaviour (no support field).
        expect(bare.support).toBeUndefined();
      });
    }
  }

  it("falls back to the box when no profile is given", () => {
    const withoutSupport = placeOnLedge({ body, borderWidth: 3, radius, character: { ...sittingSize, support: undefined }, sign: 1, flipX: false });
    expect(withoutSupport.visible.left).toBeCloseTo(35 - 0.3 * 70 + 1, 0);
  });

  it("does not change a lying (wide) character", () => {
    const lying = mask(300, 120, [[10, 60, 290, 120], [200, 10, 290, 60]]);
    const size = sizeOf(lying);
    const a = placeOnLedge({ body, borderWidth: 3, radius, character: size, sign: 1, flipX: true });
    const b = placeOnLedge({ body, borderWidth: 3, radius, character: { ...size, support: undefined }, sign: 1, flipX: true });
    expect(a).toEqual(b);
    expect(a.support).toBeUndefined();
  });
});
