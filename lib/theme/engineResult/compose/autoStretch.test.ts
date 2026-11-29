import { describe, expect, it } from "vitest";
import { createBubbleDecorationLayer, createBubbleFamilyDesignSpec, getBubbleVariantGeometry } from "@/lib/theme/bubbleBuilder";
import { BODY_BORDER, BODY_FILL, createImage, drawEllipse, drawRect, drawRoundedRect } from "./stretch/testImages";
import type { RgbaImage } from "./stretch";
import { autoStretchVariant, buildDecorationMask, specForMode, summarizeBlockers, type ArtworkRenderer } from "./autoStretch";

const spec = createBubbleFamilyDesignSpec("me");
const geometry = getBubbleVariantGeometry(spec.design, "first");

function fakeRenderer(decoration: (img: RgbaImage, color: [number, number, number]) => void): ArtworkRenderer {
  return async (_spec, _variant, mode) => {
    const img = createImage(geometry.canvas.width, geometry.canvas.height);
    if (mode === "all" || mode === "body-only") drawRoundedRect(img, { ...geometry.body, radius: geometry.radius, border: 4, borderColor: BODY_BORDER, fill: BODY_FILL });
    if (mode === "all") decoration(img, [150, 90, 40]);
    if (mode === "front-only") decoration(img, [255, 255, 255]);
    return img;
  };
}

describe("autoStretchVariant", () => {
  it("moves the stretch point away from a decoration over the body centre", async () => {
    const cx = geometry.body.x + Math.floor(geometry.body.width / 2);
    // covers the centre column but only the top part of the body
    const deco = (img: RgbaImage, c: [number, number, number]) => drawRect(img, cx - 6, geometry.body.y - 20, 40, 45, c);
    const r = await autoStretchVariant({ spec, variant: "first", render: fakeRenderer(deco) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.stretch.x < cx - 6 || r.stretch.x > cx + 34).toBe(true);
    expect(r.stretch.y).toBeGreaterThan(geometry.body.y + 25);
    expect(r.spec.design.variants?.first?.stretch).toEqual(r.stretch);
    expect(r.spec.design.variants?.first?.contentInsets).toEqual(r.contentInsets);
    // the input spec is not mutated and the new spec feeds talktheme's own geometry
    expect(spec.design.variants).toBeUndefined();
    expect(getBubbleVariantGeometry(r.spec.design, "first").stretch).toEqual(r.stretch);
  });

  it("returns solver blockers untouched with a Korean summary when nothing is safe", async () => {
    // a decoration larger than the body blocks every row and column
    const deco = (img: RgbaImage, c: [number, number, number]) =>
      drawEllipse(img, geometry.canvas.width / 2, geometry.canvas.height / 2, geometry.body.width, geometry.body.height, c);
    const r = await autoStretchVariant({ spec, variant: "first", render: fakeRenderer(deco) });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.spec).toBe(spec);
    expect(r.blockers.length).toBeGreaterThan(0);
    expect(r.summary).toContain("막힘");
    expect(r.summary).toContain("장식의 크기를 줄이거나");
    expect(r.summary).toBe(summarizeBlockers(r.blockers));
  });
});

describe("buildDecorationMask", () => {
  it("keeps front pixels and drops behind pixels hidden under the body", () => {
    const mk = (alphas: number[]): RgbaImage => ({ width: 4, height: 1, data: Uint8ClampedArray.from(alphas.flatMap((a) => [0, 0, 0, a])) });
    const mask = buildDecorationMask({
      front: mk([255, 0, 0, 0]),
      behind: mk([0, 255, 255, 0]),
      body: mk([0, 0, 255, 0]),
    });
    expect(Array.from({ length: 4 }, (_, i) => mask.data[i * 4 + 3])).toEqual([255, 255, 0, 0]);
  });
});

describe("specForMode", () => {
  const behindLayer = { ...createBubbleDecorationLayer("a"), placement: "behind" as const };
  const frontLayer = createBubbleDecorationLayer("b");
  it("makes the body invisible and filters layers by placement", () => {
    const behind = specForMode(spec, "first", "behind-only", [behindLayer, frontLayer]);
    expect(behind.design.variants?.first?.decorations).toEqual([behindLayer]);
    expect(behind.design.borderWidth).toBe(0);
    expect(behind.design.fill).toBe("rgba(0,0,0,0)");
    expect(specForMode(spec, "first", "front-only", [behindLayer, frontLayer]).design.variants?.first?.decorations).toEqual([frontLayer]);
  });
  it("body-only keeps the body and drops every layer", () => {
    const body = specForMode(spec, "first", "body-only", [behindLayer, frontLayer]);
    expect(body.design.variants?.first?.decorations).toEqual([]);
    expect(body.design.fill).toBe(spec.design.fill);
  });
});
