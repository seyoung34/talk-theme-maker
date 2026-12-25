import { describe, expect, it } from "vitest";
import {
  bubbleBodyHeightRange,
  bubbleBodyWidthRange,
  createBubbleFamilyDesignSpec,
  getBubbleVariantGeometry,
} from "@/lib/theme/bubbleBuilder";
import { archetypePresets, createArchetypeConfigs } from "./archetypes";
import { toDesignSpec } from "./config";

const base = createBubbleFamilyDesignSpec("me").design;
const art = { width: 820, height: 820 };

describe("v2-ext bodyWidth / bodyHeight", () => {
  it("leaves the app geometry byte-identical when absent", () => {
    for (const scale of [undefined, 0.76, 1, 1.4]) {
      const design = { ...base, ...(scale ? { bodyScale: scale } : {}) };
      const first = getBubbleVariantGeometry(design, "first");
      const group = getBubbleVariantGeometry(design, "group");
      const s = scale ?? 1;
      expect(first.body).toMatchObject({ width: Math.round(95 * s), height: Math.round(80 * s) });
      expect(group.body).toMatchObject({ width: Math.round(95 * s), height: Math.round(60 * s) });
    }
  });

  it("sets exact body px for first and group, group equal to first", () => {
    const design = { ...base, bodyWidth: 70, bodyHeight: 70 };
    const first = getBubbleVariantGeometry(design, "first");
    const group = getBubbleVariantGeometry(design, "group");
    expect(first.body).toMatchObject({ width: 70, height: 70 });
    expect(group.body).toMatchObject({ width: 70, height: 70 });
  });

  it("lets a variant override beat the side value, and clamps to the named ranges", () => {
    const design = { ...base, bodyWidth: 100, bodyHeight: 90, variants: { group: { bodyWidth: 80 } } };
    expect(getBubbleVariantGeometry(design, "first").body).toMatchObject({ width: 100, height: 90 });
    expect(getBubbleVariantGeometry(design, "group").body).toMatchObject({ width: 80, height: 90 });
    const tiny = getBubbleVariantGeometry({ ...base, bodyWidth: 1, bodyHeight: 1 }, "first").body;
    expect(tiny).toMatchObject({ width: bubbleBodyWidthRange.min, height: bubbleBodyHeightRange.min });
    const huge = getBubbleVariantGeometry({ ...base, canvasWidth: 300, canvasHeight: 300, bodyWidth: 9999, bodyHeight: 9999 }, "first").body;
    expect(huge).toMatchObject({ width: bubbleBodyWidthRange.max, height: bubbleBodyHeightRange.max });
  });
});

describe("archetype body sizes", () => {
  const expected = { "corner-companion": [70, 70], "edge-lean": [110, 88], "body-bubble": [150, 114], "below-speaker": [72, 68] } as const;
  it.each(archetypePresets.map((p) => p.id))("%s uses the reference body for first and continuation", (id) => {
    for (const side of ["me", "you"] as const) {
      const config = createArchetypeConfigs(id, { characterSize: art })[side];
      const design = toDesignSpec(side, config).design;
      const [w, h] = expected[id];
      expect(getBubbleVariantGeometry(design, "first").body).toMatchObject({ width: w, height: h });
      expect(getBubbleVariantGeometry(design, "group").body).toMatchObject({ width: w, height: h });
    }
  });

  it("corner-companion radius is about 0.45 of the height", () => {
    const config = createArchetypeConfigs("corner-companion", { characterSize: art }).me;
    expect(config.radius).toBe(32);
  });

  it("uses a circular 70px body for a generated character beside the bubble", () => {
    const { me } = createArchetypeConfigs("corner-companion", { generated: true, placementMode: "floating", characterSize: { width: 100, height: 100 } });
    expect({ width: me.bodyWidth, height: me.bodyHeight, radius: me.radius }).toEqual({ width: 70, height: 70, radius: 35 });
  });

  it("body-bubble parts sit on the continuation body exactly as on the first body", () => {
    for (const side of ["me", "you"] as const) {
      const config = createArchetypeConfigs("body-bubble", { characterSize: { width: 500, height: 500 } })[side];
      const design = toDesignSpec(side, config).design;
      const first = getBubbleVariantGeometry(design, "first");
      const group = getBubbleVariantGeometry(design, "group");
      const rel = (g: typeof first, p: { offsetX: number; offsetY: number }) => ({ x: g.canvas.width / 2 + p.offsetX - g.body.x, y: g.canvas.height / 2 + p.offsetY - g.body.y });
      const firstLayers = design.decorations ?? [];
      const groupLayers = design.variants?.group?.decorations ?? [];
      expect(groupLayers.length).toBe(2);
      for (const layer of groupLayers) {
        const twin = firstLayers.find((l) => l.id === layer.id)!;
        expect(rel(group, layer)).toEqual(rel(first, twin));
      }
    }
  });
});

describe("recipe round trip", () => {
  it("carries bodyWidth/bodyHeight only when the config sets them", () => {
    const config = createArchetypeConfigs("corner-companion", { characterSize: art }).me;
    expect(toDesignSpec("me", config).design).toMatchObject({ bodyWidth: 70, bodyHeight: 70 });
    const absent = toDesignSpec("me", { ...config, bodyWidth: undefined, bodyHeight: undefined });
    expect("bodyWidth" in absent.design).toBe(false);
    expect("bodyHeight" in absent.design).toBe(false);
  });
});
