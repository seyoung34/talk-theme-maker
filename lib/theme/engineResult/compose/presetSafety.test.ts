import { describe, expect, it } from "vitest";
import { getBubbleDecorationRect, getBubbleVariantGeometry } from "@/lib/theme/bubbleBuilder";
import { createArchetypeConfigs } from "./archetypes";
import { toDesignSpec } from "./config";
import { fitVariantCanvases } from "./fitCanvas";
import { solveStretch } from "./stretch";
import { BODY_BORDER, BODY_FILL, createImage, drawDecoration, drawEllipse, drawRoundedRect } from "./stretch/testImages";

/** Opaque circle approximates the processed fake-provider mascot (near-full 820px square). */
describe("face preset stretch with an opaque circular mascot", () => {
  it.each(["me", "you"] as const)("preserves safe rows and columns on %s", (side) => {
    const config = createArchetypeConfigs("corner-companion")[side];
    config.decorationFile = new File(["source"], "circle.png", { type: "image/png" });
    const spec = toDesignSpec(side, config);
    const layer = spec.design.decorations![0];
    const fit = fitVariantCanvases({ spec, layers: { first: [layer], group: [] }, sources: { [layer.id]: { width: 820, height: 820 } } });
    const fitted = fit.first.spec;
    const g = getBubbleVariantGeometry(fitted.design, "first");
    const moved = fitted.design.variants!.first!.decorations![0];
    const rect = getBubbleDecorationRect(moved, g.canvas, { width: 820, height: 820 });
    const artwork = createImage(g.canvas.width, g.canvas.height);
    drawRoundedRect(artwork, { ...g.body, radius: g.radius, border: 4, borderColor: BODY_BORDER, fill: BODY_FILL });
    const mask = drawDecoration(artwork, (img, c) => drawEllipse(img, Math.round(rect.x + rect.width / 2), Math.round(rect.y + rect.height / 2), Math.round(rect.width / 2) - 2, Math.round(rect.height / 2) - 2, c));
    const result = solveStretch({ image: artwork, body: g.body, decorationMasks: [mask] });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.stretch.y).toBeGreaterThan(rect.y + rect.height - 2);
  });
});
