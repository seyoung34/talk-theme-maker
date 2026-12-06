import { describe, expect, it } from "vitest";
import { solveStretch, type RgbaImage } from "./stretch";
import { createImage, drawRoundedRect, drawRect } from "./stretch/testImages";
import { createArchetypeConfigs } from "./archetypes";
import { estimateFacingFromMask, resolveFacing } from "./facing";
import { placeOnLedge, type ImageSize, type LedgePlacement } from "./placement";

const body = { width: 70, height: 70 };
const borderWidth = 3;
const radius = 32;

type Rig = { solved: ReturnType<typeof solveStretch>; bodyRect: { x: number; y: number; width: number; height: number }; charLeft: number; charRight: number; charBottom: number };

/** Draw body + character into one canvas the way the 9-patch sees it and run the real solver. */
function solveFor(placed: LedgePlacement, mask: RgbaImage): Rig {
  const margin = 10;
  const left = Math.floor(Math.min(placed.visible.left, -body.width / 2)) - margin;
  const right = Math.ceil(Math.max(placed.visible.right, body.width / 2)) + margin;
  const top = Math.floor(Math.min(placed.visible.top, -body.height / 2)) - margin;
  const bottom = Math.ceil(body.height / 2) + margin;
  const img = createImage(right - left, bottom - top);
  const bodyRect = { x: Math.round(-body.width / 2 - left), y: Math.round(-body.height / 2 - top), width: body.width, height: body.height };
  drawRoundedRect(img, { ...bodyRect, radius, border: borderWidth, borderColor: [90, 60, 30], fill: [250, 224, 120] });
  const decoration = createImage(img.width, img.height);
  const ox = Math.round(placed.visible.left - left);
  const oy = Math.round(placed.visible.top - top);
  for (let y = 0; y < mask.height; y++) {
    for (let x = 0; x < mask.width; x++) {
      if (mask.data[(y * mask.width + x) * 4 + 3]! <= 16) continue;
      const px = ox + x, py = oy + y;
      if (px < 0 || py < 0 || px >= img.width || py >= img.height) continue;
      const p = (py * img.width + px) * 4;
      img.data.set([150, 90, 40, 255], p);
      decoration.data.set([255, 255, 255, 255], p);
    }
  }
  const solved = solveStretch({ image: img, body: bodyRect, decorationMasks: [decoration] });
  return { solved, bodyRect, charLeft: ox, charRight: ox + mask.width - 1, charBottom: oy + mask.height - 1 };
}

function expectSolverCompatible(placed: LedgePlacement, rig: Rig, sign: 1 | -1) {
  expect(placed.check.ok).toBe(true);
  if (!rig.solved.ok) throw new Error(`solver blocked: ${rig.solved.blockers.map(b => b.message).join("; ")}`);
  const { stretch } = rig.solved;
  // Vertical stretch line (column) on the free side, at least 8 px from the character's columns.
  const columnClearance = sign === 1 ? rig.charLeft - (stretch.x + 1) : stretch.x - rig.charRight;
  expect(columnClearance).toBeGreaterThanOrEqual(8);
  // Horizontal stretch line (row) below the character's lowest pixel, at least 8 px.
  expect(stretch.y - rig.charBottom).toBeGreaterThanOrEqual(8);
}

describe("ledge geometry is solver compatible on a synthetic opaque box", () => {
  const sizes: Record<string, ImageSize> = {
    wide: { width: 1200, height: 960, content: { x: 0.02, y: 0.02, width: 0.96, height: 0.96 } },
    upright: { width: 900, height: 1000, content: { x: 0.1, y: 0.05, width: 0.8, height: 0.9 } },
  };
  for (const [name, size] of Object.entries(sizes)) {
    for (const sign of [1, -1] as const) {
      it(`${name}, ${sign === 1 ? "me" : "you"}`, () => {
        const placed = placeOnLedge({ body, borderWidth, radius, character: size, sign, flipX: sign === 1 });
        const w = Math.round(placed.visible.width), h = Math.round(placed.visible.height);
        const mask = createImage(w, h);
        drawRect(mask, 0, 0, w, h, [255, 255, 255]);
        const rig = solveFor(placed, mask);
        expectSolverCompatible(placed, rig, sign);
      });
    }
  }
});

describe("old floating placement still composes", () => {
  it("keeps the floating decoration for demo art", () => {
    const wide: ImageSize = { width: 1200, height: 960, content: { x: 0.02, y: 0.02, width: 0.96, height: 0.96 } };
    const demo = createArchetypeConfigs("corner-companion", { characterSize: wide });
    const floating = createArchetypeConfigs("corner-companion", { characterSize: wide, generated: true, placementMode: "floating" });
    expect(floating.me.decoration).toEqual(demo.me.decoration);
    expect(demo.me.stretchBias).toBeUndefined();
    // Floating sits above the corner (offset -1.31 x body height); nothing overlaps the body.
    expect(demo.me.decoration.offsetY).toBeLessThan(-body.height);
  });
});

describe("estimateFacingFromMask on synthetic silhouettes", () => {
  function silhouette(draw: (x: number, y: number) => boolean): RgbaImage {
    const img = createImage(200, 100);
    for (let y = 0; y < 100; y++) for (let x = 0; x < 200; x++) if (draw(x, y)) img.data[(y * 200 + x) * 4 + 3] = 255;
    return img;
  }
  const lying = (x: number, y: number) => (y > 60 && x > 10 && x < 190) || (y > 10 && x > 120 && x < 190);
  it("reads a tall head on the right and its mirror on the left", () => {
    expect(estimateFacingFromMask(silhouette(lying)).facing).toBe("right");
    expect(estimateFacingFromMask(silhouette((x, y) => lying(199 - x, y))).facing).toBe("left");
  });
  it("calls a symmetric or empty mask front", () => {
    expect(estimateFacingFromMask(silhouette((x, y) => y > 20 && x > 60 && x < 140)).facing).toBe("front");
    expect(estimateFacingFromMask(createImage(10, 10)).facing).toBe("front");
  });
  it("judge wins unless it is inconclusive", () => {
    const right = estimateFacingFromMask(silhouette(lying));
    expect(resolveFacing(undefined, right)).toMatchObject({ facing: "right", source: "mask" });
    expect(resolveFacing("front", undefined)).toMatchObject({ facing: "front", source: "judge" });
    expect(resolveFacing(undefined, undefined)).toMatchObject({ facing: undefined, source: "none" });
  });
});
