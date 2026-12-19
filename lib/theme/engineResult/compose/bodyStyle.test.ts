import { describe, expect, it } from "vitest";
import { createBubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder/geometry";
import { applyBodyStylePatchForRoles, applyBodyStyleToDesignSpec, getMixedBodyStyleFields, isBubbleBodyRole, sanitizeBodyStyleMap, bubbleTextContrast, resolveBodyStyle } from "./bodyStyle";
import { createEmptyRoleDraft, projectDraftToPlatform, liftDraftFromPlatform } from "@/lib/theme/role/projection";
import { liftDraftIncremental } from "@/lib/theme/role/incrementalLift";
import { createRoleDraftSignature } from "@/components/project/draftSignature";

describe("body style", () => {
  it("normalizes colors, clamps finite widths and removes empty styles", () => {
    expect(sanitizeBodyStyleMap({ me: { fill: "#abc", borderColor: "bad", borderWidth: 99 }, you: { fill: "no", borderWidth: NaN } })).toEqual({ me: { fill: "#AABBCC", borderWidth: 6 } });
    expect(sanitizeBodyStyleMap({ you: {} })).toBeUndefined();
  });
  it("preserves source layout and decoration identity", () => {
    const spec = createBubbleFamilyDesignSpec("me");
    spec.design.variants = { first: { canvasWidth: 300, canvasHeight: 300 }, group: { canvasWidth: 300, canvasHeight: 300, decorations: [] } };
    const next = applyBodyStyleToDesignSpec(spec, { fill: "#000", borderWidth: 0 });
    expect(next.design.variants).toBe(spec.design.variants);
    expect(next.design.decorations).toBe(spec.design.decorations);
    expect(next.design.preset).toBe(spec.design.preset);
    expect(next.design.borderWidth).toBe(0);
    expect(next.design.textColor).toBe("#FFFFFF");
    expect(spec.design.fill).not.toBe("#000000");
  });
  it("clamps stroke to the tightest variant canvas margin", () => {
    const spec = createBubbleFamilyDesignSpec("me");
    spec.design.variants = { first: { canvasWidth: 95, canvasHeight: 80, bodyWidth: 95, bodyHeight: 80, bodyOffsetX: 0, bodyOffsetY: 0 } };
    const next = applyBodyStyleToDesignSpec(spec, { borderWidth: 6 });
    expect(next.design.borderWidth).toBe(0);
    expect(next.design.variants).toBe(spec.design.variants);
  });
  it("calculates WCAG contrast", () => {
    expect(bubbleTextContrast("#000", "#fff")).toBeCloseTo(21);
    expect(bubbleTextContrast("#aaa", "#aaa")).toBe(1);
  });
  it("survives platform round trips and incremental edits including reset", () => {
    const source = createEmptyRoleDraft();
    source.bubble.bodyStyle = { me: { fill: "#123456", borderWidth: 0 }, bubble_you_2: { fill: "#ABCDEF" } };
    const signature = createRoleDraftSignature(source);
    const android = projectDraftToPlatform(source, "android").draft;
    const lifted = liftDraftFromPlatform(android, "android", source).draft;
    const ios = projectDraftToPlatform(lifted, "ios").draft;
    expect(liftDraftFromPlatform(ios, "ios", lifted).draft.bubble.bodyStyle).toEqual(source.bubble.bodyStyle);
    expect(createRoleDraftSignature(lifted)).toBe(signature);
    const cache = liftDraftIncremental(undefined, ios, "ios", lifted);
    const changed = { ...ios, bubbleBodyStyle: { you: { fill: "#FFFFFF" } } };
    const next = liftDraftIncremental(cache, changed, "ios", lifted);
    expect(next.output.bubble.bodyStyle).toEqual(changed.bubbleBodyStyle);
    expect(liftDraftIncremental(next, { ...changed, bubbleBodyStyle: undefined }, "ios", lifted).output.bubble.bodyStyle).toBeUndefined();
  });
});

it("resolves role overrides over legacy side defaults", () => {
 const style = sanitizeBodyStyleMap({ me: { fill: "#123", borderWidth: 2 }, bubble_me_1: { fill: "#fff" } });
 expect(resolveBodyStyle(style, "bubble_me_1")).toEqual({ fill: "#FFFFFF", borderWidth: 2 });
 expect(resolveBodyStyle(style, "bubble_me_2")).toEqual({ fill: "#112233", borderWidth: 2 });
});
it("detects mixed fields and patches only touched fields per role", () => {
 const designs = {
  bubble_me_1: createBubbleFamilyDesignSpec("me"),
  bubble_you_2: createBubbleFamilyDesignSpec("you"),
 };
 const base = {
  bubble_me_1: { fill: "#FFF5C0", borderColor: "#222222", borderWidth: 1 },
  bubble_you_2: { fill: "#FFFFFF", borderColor: "#222222", borderWidth: 1 },
 };
 expect(isBubbleBodyRole("bubble_you_2")).toBe(true);
 expect(isBubbleBodyRole("chat_background")).toBe(false);
 expect(getMixedBodyStyleFields(designs, base, ["bubble_me_1", "bubble_you_2"])).toEqual({
  fill: true,
  borderColor: false,
  borderWidth: false,
 });
 expect(
  applyBodyStylePatchForRoles(base, ["bubble_me_1", "bubble_you_2"], { fill: "#000000", borderWidth: 3 }, new Set(["borderWidth"])),
 ).toEqual({
  bubble_me_1: { fill: "#FFF5C0", borderColor: "#222222", borderWidth: 3 },
  bubble_you_2: { fill: "#FFFFFF", borderColor: "#222222", borderWidth: 3 },
 });
});
