import { describe, expect, it } from "vitest";
import { getBubbleVariantGeometry, type BubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder";
import { createArchetypeConfigs } from "./archetypes";
import { toDesignSpec } from "./config";
import { fitVariantCanvases, outerPadding } from "./fitCanvas";
import type { ImageSize } from "./placement";

const seal: ImageSize = { width: 1185, height: 906, content: { x: 16 / 1185, y: 18 / 906, width: 1152 / 1185, height: 872 / 906 } };
const layersFor = (spec: BubbleFamilyDesignSpec, variant: "first" | "group") =>
  spec.design.variants?.[variant]?.decorations ?? (variant === "first" ? (spec.design.decorations ?? []) : []);

function fit(side: "me" | "you", mode: "ledge" | "floating") {
  const config = createArchetypeConfigs("corner-companion", { characterSize: seal, generated: mode === "ledge", placementMode: mode })[side];
  config.decorationFile = new File(["x"], "c.png", { type: "image/png" });
  const spec = toDesignSpec(side, config);
  const layers = { first: layersFor(spec, "first"), group: layersFor(spec, "group") };
  const sources = Object.fromEntries(layers.first.map((l) => [l.id, { width: seal.width, height: seal.height, content: seal.content }]));
  const out = fitVariantCanvases({ spec, layers, sources });
  return {
    first: getBubbleVariantGeometry(out.first.spec.design, "first"),
    group: getBubbleVariantGeometry(out.group.spec.design, "group"),
    out,
  };
}

// Mirrors drawChat: me canvas right edge at (1080 - sideInset), you canvas left edge at otherSideInset.
const anchorMe = 1080 - 40;
const anchorYou = 168;
const bodyOuterX = (side: "me" | "you", g: ReturnType<typeof fit>["first"]) =>
  side === "me" ? anchorMe - g.canvas.width + g.body.x + g.body.width : anchorYou + g.body.x;

describe("continuation keeps the first message's outer padding", () => {
  for (const side of ["me", "you"] as const) {
    for (const mode of ["floating", "ledge"] as const) {
      it(`${mode} ${side}: equal outer offset, aligned body outer edges, valid stretch`, () => {
        const { first, group, out } = fit(side, mode);
        expect(outerPadding(group, side)).toBe(outerPadding(first, side));
        // Rendering: the screen x of the body outer edge is identical for first and continuation.
        expect(bodyOuterX(side, group)).toBe(bodyOuterX(side, first));
        // Inner side gets no extra padding: the group is the tight body plus the outer padding.
        const innerPad = side === "me" ? group.body.x : group.canvas.width - (group.body.x + group.body.width);
        expect(innerPad).toBeLessThanOrEqual(12);
        expect(group.canvas.height).toBe(out.group.after.height);
        // Stretch point and insets stay inside the canvas and body.
        const v = { stretch: group.stretch };
        expect(v.stretch.x).toBeGreaterThan(group.body.x);
        expect(v.stretch.x).toBeLessThan(group.body.x + group.body.width);
        expect(group.content.x + group.content.width).toBeLessThanOrEqual(group.canvas.width);
      });
    }
  }
});

describe("explicit stretch and insets on the group variant move with the outer padding", () => {
  it.each(["me", "you"] as const)("%s", (side) => {
    const config = createArchetypeConfigs("corner-companion", { characterSize: seal, generated: true })[side];
    config.decorationFile = new File(["x"], "c.png", { type: "image/png" });
    const spec = toDesignSpec(side, config);
    const layers = { first: layersFor(spec, "first"), group: [] };
    const sources = Object.fromEntries(layers.first.map((l) => [l.id, { ...seal }]));
    const base = fitVariantCanvases({ spec, layers, sources });
    const plain = getBubbleVariantGeometry(base.group.spec.design, "group");
    // Tight group canvas (no padding alignment) is what the unaligned fit would give: the body is centred, so inner == outer pad.
    const oldBody = getBubbleVariantGeometry(spec.design, "group").body;
    const withStretch: BubbleFamilyDesignSpec = {
      ...spec,
      design: { ...spec.design, variants: { ...spec.design.variants, group: { ...spec.design.variants?.group, stretch: { x: oldBody.x + Math.round(oldBody.width / 2), y: oldBody.y + Math.round(oldBody.height / 2) }, contentInsets: { top: 18, left: 18, right: 18, bottom: 18 } } } },
    };
    const out = fitVariantCanvases({ spec: withStretch, layers, sources });
    const g = getBubbleVariantGeometry(out.group.spec.design, "group");
    const first = getBubbleVariantGeometry(out.first.spec.design, "first");
    expect(outerPadding(g, side)).toBe(outerPadding(first, side));
    const v = out.group.spec.design.variants!.group!;
    // Insets sum with the content rect to the canvas; the stretch point is still inside the body.
    expect(v.contentInsets!.left + v.contentInsets!.right).toBeGreaterThan(0);
    expect(g.canvas.width - v.contentInsets!.left - v.contentInsets!.right).toBeGreaterThanOrEqual(24);
    expect(v.stretch!.x).toBeGreaterThan(g.body.x);
    expect(v.stretch!.x).toBeLessThan(g.body.x + g.body.width);
    expect(plain.canvas.height).toBe(g.canvas.height);
  });
});
