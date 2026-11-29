import { describe, expect, it } from "vitest";
import { getBubbleDecorationSize, getBubbleVariantGeometry } from "@/lib/theme/bubbleBuilder";
import { createPlannedConfigs, type ComposePlan } from "./planned";
import { toDesignSpec } from "./config";

const character = new File(["art"], "cat.png", { type: "image/png" });
const plan: ComposePlan = { archetype: "corner-companion", palette: [] };

describe("createPlannedConfigs", () => {
  it.each([
    ["corner-companion", "corner-companion"],
    ["edge-lean", "edge-lean"],
    ["body-bubble", "body-bubble"],
    ["below-speaker", "below-speaker"],
    ["face", "corner-companion"],
    ["hug", "edge-lean"],
    ["peek", "edge-lean"],
    ["thought", "below-speaker"],
    ["stretch", "body-bubble"],
  ])("maps plan archetype %s to %s", (archetype, expected) => {
    const result = createPlannedConfigs({ ...plan, archetype } as ComposePlan, character);
    expect(result.preset).toBe(expected);
    expect(result.configs.me.archetype).toBe(expected);
    expect(result.configs.you.decorationFile).toBe(character);
    expect(result.configs.me.decorationFile).toBe(character);
    if (expected === "body-bubble") expect(result.configs.me.parts?.map(part => part.id)).toEqual(["tail", "paw"]);
  });

  it("scales the character from its pixel size", () => {
    const size = { width: 820, height: 820 };
    const result = createPlannedConfigs(plan, character, { characterSize: size });
    const body = getBubbleVariantGeometry(toDesignSpec("me", result.configs.me).design, "first").body;
    const drawn = getBubbleDecorationSize(result.configs.me.decoration, size);
    // Square art on the square 70x70 body: the 2.1 x width cap binds before 2.2 x height.
    expect(drawn.height).toBeCloseTo(Math.min(2.2 * body.height, 2.1 * body.width), 0);
  });

  it("keeps the continuation body-only by default and adds a small prop on request", () => {
    const plain = createPlannedConfigs(plan, character);
    expect(plain.configs.me.accentFile).toBeNull();
    expect(toDesignSpec("me", plain.configs.me).design.variants?.group).toBeUndefined();
    const size = { width: 500, height: 600 };
    const withProp = createPlannedConfigs({ ...plan, continuation: "small-prop" }, character, { characterSize: size });
    const first = getBubbleDecorationSize(withProp.configs.me.decoration, size);
    const prop = getBubbleDecorationSize(withProp.configs.me.accent, size);
    const ratio = (prop.width * prop.height) / (first.width * first.height);
    expect(ratio).toBeGreaterThanOrEqual(0.12);
    expect(ratio).toBeLessThanOrEqual(0.16);
    expect(toDesignSpec("me", withProp.configs.me).design.variants?.group?.decorations).toHaveLength(1);
  });

  it("keeps the same art on body-bubble continuations whatever the continuation option", () => {
    const result = createPlannedConfigs({ ...plan, archetype: "body-bubble", continuation: "small-prop" }, character);
    expect(result.configs.me.accentFile).toBeNull();
    expect(toDesignSpec("me", result.configs.me).design.variants?.group?.decorations).toHaveLength(2);
  });

  it("draws no you-side character for a body-only partner", () => {
    for (const archetype of ["corner-companion", "edge-lean", "body-bubble", "below-speaker"] as const) {
      const result = createPlannedConfigs({ ...plan, archetype, partner: "body-only", continuation: "small-prop" }, character);
      expect(result.configs.you.decorationFile).toBeNull();
      expect(result.configs.you.accentFile).toBeNull();
      expect(result.configs.you.parts).toEqual([]);
      expect(result.configs.me.decorationFile).toBe(character);
    }
  });

  it("mirrors the same character for the default partner and keeps a separate partner file unmirrored", () => {
    const mirrored = createPlannedConfigs(plan, character);
    expect(mirrored.configs.you.decoration.flipX).toBe(true);
    const partner = new File(["pose"], "pose.png", { type: "image/png" });
    const separate = createPlannedConfigs(plan, character, { partnerFile: partner });
    expect(separate.configs.you.decorationFile).toBe(partner);
    expect(separate.configs.you.decoration.flipX).toBe(false);
    expect(separate.configs.you.decoration.offsetX).toBe(-separate.configs.me.decoration.offsetX);
  });

  it("uses safe opaque hex colors and selects readable text and contrasting borders", () => {
    const result = createPlannedConfigs({ ...plan, palette: ["url(javascript:bad)", "#abc", "#112233", "#ffffff"] }, character);
    expect(result.configs.me.fill).toBe("#aabbcc");
    expect(result.configs.you.fill).toBe("#112233");
    expect(result.configs.me.borderColor).toBe("#000000");
    expect(result.configs.you.borderColor).toBe("#ffffff");
    expect(toDesignSpec("you", result.configs.you).design.textColor).toBe("#FFFFFF");
  });

  it("leaves default colors intact when the palette has no supported opaque hex", () => {
    const result = createPlannedConfigs({ ...plan, palette: ["transparent", "#abcdef00", "red", "#12"] }, character);
    expect(result.configs.me.fill).toBe("#F8B4C8");
    expect(result.configs.you.fill).toBe("#FFFFFF");
  });
});

describe("createPlannedConfigs for generated characters", () => {
  const sampleUrls = (configs: ReturnType<typeof createPlannedConfigs>["configs"]) =>
    [...(configs.me.parts ?? []), ...(configs.you.parts ?? [])].filter(part => part.sourceUrl).map(part => part.sourceUrl);

  it.each(["edge-lean", "body-bubble"])("falls back from %s with a notice and no sample parts", archetype => {
    const result = createPlannedConfigs({ ...plan, archetype } as ComposePlan, character, { generated: true });
    expect(result.preset).toBe("corner-companion");
    expect(result.notice).toContain("corner-companion");
    expect(sampleUrls(result.configs)).toEqual([]);
  });

  it("draws the thought dots by code in body colors", () => {
    const result = createPlannedConfigs({ ...plan, archetype: "below-speaker", palette: ["#112233", "#445566"] }, character, { generated: true });
    expect(sampleUrls(result.configs)).toEqual([]);
    expect(result.configs.me.parts?.[0]?.drawn).toMatchObject({ kind: "thought-dots", fill: "#112233" });
    expect(result.configs.you.parts?.[0]?.drawn).toMatchObject({ fill: "#445566" });
  });

  it("keeps sample parts when not generated and draws the partner image unmirrored", () => {
    const hand = createPlannedConfigs({ ...plan, archetype: "edge-lean" }, character);
    expect(sampleUrls(hand.configs).length).toBeGreaterThan(0);
    const partner = new File(["p"], "partner.png", { type: "image/png" });
    const result = createPlannedConfigs(plan, character, { generated: true, partnerFile: partner, partnerSize: { width: 800, height: 900 } });
    expect(result.configs.you.decorationFile).toBe(partner);
    expect(result.configs.you.decoration.flipX).toBe(false);
  });
});

describe("bubble outline", () => {
  const colored: ComposePlan = { ...plan, palette: ["#FFE6ED", "#FFFFFF", "#282328"] };
  const ratio = (a: string, b: string) => {
    const l = (hex: string) => { const c = [1, 3, 5].map(o => { const v = parseInt(hex.slice(o, o + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722; };
    return (Math.max(l(a), l(b)) + 0.05) / (Math.min(l(a), l(b)) + 0.05);
  };
  it("keeps the plan outline for plans that do not choose (old plans)", () => {
    const { configs } = createPlannedConfigs(colored, character);
    expect(configs.me.borderColor).toBe("#282328");
    expect(configs.me.borderWidth).toBeGreaterThan(0);
  });
  it("tonal: a darker shade of each side's own fill, readable but never a hard dark line", () => {
    const { configs } = createPlannedConfigs({ ...colored, bubbleBorder: "tonal" }, character);
    for (const side of ["me", "you"] as const) {
      const { fill, borderColor } = configs[side];
      expect(borderColor, side).not.toBe("#282328");
      expect(ratio(borderColor, fill), side).toBeGreaterThanOrEqual(1.5);
      expect(ratio(borderColor, fill), side).toBeLessThan(4);
    }
    // The me outline is a deeper pink of #FFE6ED; the white side borrows that hue instead of a neutral gray.
    const [r, g, b] = [1, 3, 5].map(o => parseInt(configs.me.borderColor.slice(o, o + 2), 16));
    expect(r).toBeGreaterThan(g!); expect(r).toBeGreaterThan(b!);
    const you = [1, 3, 5].map(o => parseInt(configs.you.borderColor.slice(o, o + 2), 16));
    expect(you[0]).toBeGreaterThan(you[1]!);
  });
  it("none: no outline on either side", () => {
    const { configs } = createPlannedConfigs({ ...colored, bubbleBorder: "none" }, character);
    expect(configs.me.borderWidth).toBe(0);
    expect(configs.you.borderWidth).toBe(0);
    expect(toDesignSpec("me", configs.me).design.borderWidth).toBe(0);
    // The white side keeps no line but is tinted so it does not disappear on a white wallpaper.
    expect(configs.you.fill).not.toBe("#FFFFFF");
    expect(ratio(configs.you.fill, "#FFFFFF")).toBeGreaterThan(1.03);
    expect(configs.me.fill).toBe("#ffe6ed");
  });
  it("palette: the plan outline color when it reads against the fill", () => {
    expect(createPlannedConfigs({ ...colored, bubbleBorder: "palette" }, character).configs.me.borderColor).toBe("#282328");
  });
});
