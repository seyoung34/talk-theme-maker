import { describe, expect, it } from "vitest";
import { getBubbleDecorationRect, getBubbleVariantGeometry } from "@/lib/theme/bubbleBuilder";
import { archetypePresets, createArchetypeConfigs } from "./archetypes";
import { toDesignSpec } from "./config";

const sizes = [
  { width: 820, height: 820 },
  { width: 400, height: 600 },
  { width: 600, height: 400 },
];

describe("corner-companion geometry", () => {
  it.each(sizes)("sizes and places the character near the reference targets for $width x $height", (size) => {
    for (const side of ["me", "you"] as const) {
      const config = createArchetypeConfigs("corner-companion", { characterSize: size })[side];
      const geometry = getBubbleVariantGeometry(toDesignSpec(side, config).design, "first");
      const body = geometry.body;
      const rect = getBubbleDecorationRect(config.decoration, geometry.canvas, size);
      // Body about 70 px, border 3, corner radius about 0.45 of the height.
      expect(body.width).toBeGreaterThanOrEqual(66);
      expect(body.width).toBeLessThanOrEqual(76);
      expect(body.height).toBeGreaterThanOrEqual(58);
      expect(config.borderWidth).toBe(3);
      expect(geometry.radius / body.height).toBeCloseTo(0.45, 1);
      // Character: 2.2 x body height unless the 2.1 x width cap binds.
      // A wide character (aspect > 1.2) is sized by width instead: 2.4 x body width, height still capped.
      const wide = size.width / size.height > 1.2;
      expect(rect.height).toBeLessThanOrEqual(2.2 * body.height + 0.5);
      expect(rect.width).toBeLessThanOrEqual((wide ? 2.4 : 2.1) * body.width + 0.5);
      if (!wide && rect.width < 2.1 * body.width - 1) expect(rect.height).toBeCloseTo(2.2 * body.height, 0);
      // Centre relative to the body centre in body units: me (+1.24, -1.30), you mirrored.
      const sign = side === "me" ? 1 : -1;
      const centerX = rect.x + rect.width / 2 - (body.x + body.width / 2);
      const centerY = rect.y + rect.height / 2 - (body.y + body.height / 2);
      // A wide character moves outward by half of its extra width; its inner edge stays put.
      if (wide) expect(sign * centerX / body.width).toBeGreaterThanOrEqual(1.24);
      else expect(centerX / body.width).toBeCloseTo(sign * 1.24, 1);
      expect(centerY / body.height).toBeCloseTo(-1.3, 1);
      expect(config.placement).toBe("front");
    }
  });

  it.each(sizes)("keeps the stretch point clear of the character for $width x $height", (size) => {
    for (const side of ["me", "you"] as const) {
      const config = createArchetypeConfigs("corner-companion", { characterSize: size })[side];
      const geometry = getBubbleVariantGeometry(toDesignSpec(side, config).design, "first");
      const rect = getBubbleDecorationRect(config.decoration, geometry.canvas, size);
      const stretch = geometry.stretch;
      const verticalClearance = stretch.y - (rect.y + rect.height);
      const horizontalClearance = side === "me" ? rect.x - stretch.x : stretch.x - (rect.x + rect.width);
      expect(verticalClearance).toBeGreaterThanOrEqual(12);
      expect(horizontalClearance).toBeGreaterThanOrEqual(10);
    }
  });

  it("fits the reference canvas ceiling", () => {
    const config = createArchetypeConfigs("corner-companion").me;
    expect(config.canvasWidth).toBeLessThanOrEqual(200);
    expect(config.canvasHeight).toBeLessThanOrEqual(205);
  });
});

describe("other archetypes", () => {
  it("lists corner-companion first as the default", () => {
    expect(archetypePresets[0].id).toBe("corner-companion");
  });

  it("puts the body-bubble head on the text-start top corner", () => {
    const size = { width: 500, height: 500 };
    const { me, you } = createArchetypeConfigs("body-bubble", { characterSize: size });
    expect(me.decoration.offsetX).toBeLessThan(0);
    expect(you.decoration.offsetX).toBeGreaterThan(0);
    const body = getBubbleVariantGeometry(toDesignSpec("me", me).design, "first").body;
    const rect = getBubbleDecorationRect(me.decoration, { width: me.canvasWidth, height: me.canvasHeight }, size);
    expect(rect.height / body.height).toBeGreaterThanOrEqual(0.55);
    expect(rect.height / body.height).toBeLessThanOrEqual(0.65);
    expect(me.stretchBias?.x).toBeGreaterThan(0.5);
    expect(you.stretchBias?.x).toBeLessThan(0.5);
  });

  it("biases edge-lean stretch to the lower side away from the character", () => {
    const { me, you } = createArchetypeConfigs("edge-lean");
    expect(me.stretchBias).toEqual({ x: 0.38, y: 0.62 });
    expect(you.stretchBias?.x).toBeCloseTo(0.62, 5);
  });

  it("places the below-speaker character under and beside the body", () => {
    const me = createArchetypeConfigs("below-speaker").me;
    expect(me.decoration.offsetX).toBeGreaterThan(0);
    expect(me.decoration.offsetY).toBeGreaterThan(0);
    expect(me.parts?.map(part => part.id)).toEqual(["thought-dots"]);
  });
});

describe("corner-companion sizing of a wide (lying) character", () => {
  const visible = (size: { width: number; height: number; content?: { x: number; y: number; width: number; height: number } }) => {
    const config = createArchetypeConfigs("corner-companion", { characterSize: size }).me;
    const geometry = getBubbleVariantGeometry(toDesignSpec("me", config).design, "first");
    const rect = getBubbleDecorationRect(config.decoration, geometry.canvas, size);
    const c = size.content ?? { x: 0, y: 0, width: 1, height: 1 };
    return { body: geometry.body, width: rect.width * c.width, height: rect.height * c.height };
  };

  it("sizes a wide character by width (2.4 x body width) with the height capped at 2.2 x body height", () => {
    const wide = visible({ width: 1000, height: 600, content: { x: 0, y: 0, width: 1, height: 1 } });
    expect(wide.width).toBeCloseTo(2.4 * wide.body.width, 0);
    expect(wide.height).toBeLessThanOrEqual(2.2 * wide.body.height + 0.5);
  });

  it("keeps the 2.1 x width cap for a square character", () => {
    const square = visible({ width: 1000, height: 1000, content: { x: 0, y: 0, width: 1, height: 1 } });
    expect(square.height).toBeLessThanOrEqual(2.2 * square.body.height + 0.5);
    expect(square.width).toBeCloseTo(2.1 * square.body.width, 0);
  });

  it("is larger than the old width-capped result for the same wide character", () => {
    const wide = visible({ width: 1000, height: 600, content: { x: 0, y: 0, width: 1, height: 1 } });
    // Old rule: width capped at 2.1 x body width.
    expect(wide.width).toBeGreaterThan(2.1 * wide.body.width + 5);
  });

  it("caps the height when the wide character is not that wide", () => {
    const mild = visible({ width: 1000, height: 780, content: { x: 0, y: 0, width: 1, height: 1 } }); // aspect 1.28
    expect(mild.height).toBeLessThanOrEqual(2.2 * mild.body.height + 0.5);
  });
});

describe("bodyShape square (pixel-art themes)", () => {
  const ids = ["corner-companion", "edge-lean", "body-bubble", "below-speaker"] as const;
  it.each(ids)("gives %s a sharp-cornered body on both sides", (id) => {
    const configs = createArchetypeConfigs(id, { bodyShape: "square" });
    expect([configs.me.preset, configs.you.preset]).toEqual(["square", "square"]);
  });
  it("leaves every archetype's own preset alone by default", () => {
    expect(createArchetypeConfigs("corner-companion").me.preset).toBe("rounded");
    expect(createArchetypeConfigs("body-bubble").me.preset).toBe("capsule");
    expect(createArchetypeConfigs("edge-lean", { generated: true }).me.preset).toBe(createArchetypeConfigs("edge-lean", { generated: true, bodyShape: undefined }).me.preset);
  });
  it("keeps sizes and placement of the default layout", () => {
    const rounded = createArchetypeConfigs("corner-companion");
    const square = createArchetypeConfigs("corner-companion", { bodyShape: "square" });
    expect({ ...square.me, preset: rounded.me.preset }).toEqual(rounded.me);
  });
});
