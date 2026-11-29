import { describe, expect, it } from "vitest";
import { createBubbleFamilyDesignSpec, getBubbleVariantGeometry } from "@/lib/theme/bubbleBuilder";
import { fitVariantCanvases } from "./fitCanvas";
import { archetypePresets, createArchetypeConfigs } from "./archetypes";
import { validateBubbleGeometry } from "./validateGeometry";
import { toDesignSpec } from "./config";

describe("compact variant fitting", () => {
  it("fits a continuation separately and keeps legacy canvas limits", () => {
    const spec = createBubbleFamilyDesignSpec("me");
    spec.design.canvasWidth = 250; spec.design.canvasHeight = 230;
    const layer = { id: "face", offsetX: -50, offsetY: -64, scale: 1.2, flipX: false };
    const fit = fitVariantCanvases({ spec, layers: { first: [layer], group: [] }, sources: { face: { width: 96, height: 96 } } });
    expect(fit.group.after.height).toBeLessThan(fit.first.after.height);
    expect(fit.group.after.height).toBeLessThan(150);
    const g = getBubbleVariantGeometry(fit.group.spec.design, "group");
    expect(g.canvas).toEqual(fit.group.after);
    expect(g.body.y).toBeGreaterThanOrEqual(0);
    expect(getBubbleVariantGeometry({ ...spec.design, canvasHeight: 20 }, "group").canvas.height).toBe(150);
  });
  it("has distinct relationships and mirrored sides", () => {
    expect(archetypePresets.map(p => p.id)).toEqual(["corner-companion", "edge-lean", "body-bubble", "below-speaker"]);
    const lean = createArchetypeConfigs("edge-lean");
    expect(lean.me.placement).toBe("behind");
    expect(lean.me.parts?.some(p => p.placement === "front" && p.id === "paw")).toBe(true);
    expect(lean.me.decoration.offsetX).toBeGreaterThan(0);
    expect(lean.me.decoration.offsetX).toBe(-lean.you.decoration.offsetX);
    expect(createArchetypeConfigs("body-bubble").me.preset).toBe("capsule");
  });
  it("maps independent parts into first and group layers with stable unique IDs", () => {
    const configs = createArchetypeConfigs("body-bubble");
    const spec = toDesignSpec("me", configs.me);
    expect(spec.design.decorations?.map(x => [x.id, x.placement])).toEqual([
      ["builder-part-me-tail", "behind"], ["builder-part-me-paw", "front"],
    ]);
    expect(spec.design.variants?.group?.decorations?.map(x => x.id)).toEqual(["builder-part-me-tail", "builder-part-me-paw"]);
    const hug = toDesignSpec("you", createArchetypeConfigs("edge-lean").you);
    expect(hug.design.decorations?.[0].id).toBe("builder-part-you-paw");
  });
  it("rejects invalid geometry including insufficient Android marker space", () => {
    const valid = { stretch: { x: 30, y: 20 }, contentInsets: { left: 10, right: 10, top: 10, bottom: 10 } };
    expect(validateBubbleGeometry(valid, 80, 60)).toEqual([]);
    expect(validateBubbleGeometry({ ...valid, stretch: { x: 79, y: 20 } }, 80, 60).length).toBeGreaterThan(0);
    expect(validateBubbleGeometry({ ...valid, contentInsets: { ...valid.contentInsets, left: 90 } }, 80, 60).length).toBeGreaterThan(0);
  });
});
