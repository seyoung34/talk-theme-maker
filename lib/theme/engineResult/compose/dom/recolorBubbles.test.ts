import { describe, expect, it, vi } from "vitest";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
import { createBubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder/geometry";
import { recolorBubbles, canRecolorBubbles, getChangedRecolorRoles, recolorRoles } from "./recolorBubbles";
vi.mock("@/lib/theme/bubbleBuilder/render", () => ({ generateBubbleAsset: vi.fn(async ({ spec, variant }) => ({ spec, warnings: [], asset: { platform: "ios", role: `bubble_${spec.side}_${variant === "first" ? 1 : 2}`, variant, file: new File([spec.design.fill], "bubble.png") } })) }));
function source() {
 const draft = createEmptyRoleDraft();
 for (const role of recolorRoles) {
   const side = role.includes("me") ? "me" : "you";
   const spec = createBubbleFamilyDesignSpec(side);
   spec.design.variants = { first: { canvasWidth: 300 }, group: { decorations: [] } };
   draft.bubble.designs[role] = spec;
 }
 return draft;
}
describe("recolor canonical bubbles", () => {
 it("updates all four assets while keeping source recipes and geometry", async () => {
   const draft = source();
   const result = await recolorBubbles(draft, { me: { fill: "#000" } });
   expect(result.bubble.designs).toEqual(draft.bubble.designs);
   expect(result.bubble.geometry).toBe(draft.bubble.geometry);
   expect(result.bubble.bodyStyle).toEqual({ me: { fill: "#000000" } });
   for (const role of recolorRoles) expect(result.uploads[role]).toHaveLength(1);
   expect(draft.uploads).toEqual({});
   expect((await recolorBubbles(result)).bubble.bodyStyle).toBeUndefined();
 });
 it("renders only applied roles and preserves protected uploads and settings", async () => {
   const draft = source();
   draft.uploads.bubble_you_1 = [{ id: "protected", file: new File(["manual"], "manual.png"), source: "user" }];
   draft.selections.bubble_you_1 = "protected";
   draft.bubble.flipX.bubble_you_1 = true;
   // Missing source on a protected role must not prevent rendering an applied role.
   delete draft.bubble.designs.bubble_you_2;
   const result = await recolorBubbles(draft, { me: { fill: "#000" } }, ["bubble_me_1"]);
   expect(result.uploads.bubble_you_1).toEqual(draft.uploads.bubble_you_1);
   expect(result.selections.bubble_you_1).toBe("protected");
   expect(result.bubble.flipX.bubble_you_1).toBe(true);
   expect(result.uploads.bubble_me_1).toHaveLength(1);
   expect(result.uploads.bubble_me_2).toBeUndefined();
 });
 it("guards missing or integrated inputs and missing layer files", async () => {
   expect(canRecolorBubbles(createEmptyRoleDraft())).toBe(false);
   const draft = source();
   draft.bubble.designs.bubble_me_1!.design.decorations = [{ id: "missing", offsetX: 0, offsetY: 0, scale: 1, flipX: false }];
   expect(canRecolorBubbles(draft)).toBe(false);
   await expect(recolorBubbles(draft)).rejects.toThrow();
 });
});

it("renders an individual role override without recoloring its sibling", async () => {
 const draft = source();
 const result = await recolorBubbles(draft, { bubble_me_1: { fill: "#123456" } });
 const render = (await import("@/lib/theme/bubbleBuilder/render")).generateBubbleAsset;
 const calls = vi.mocked(render).mock.calls.slice(-4);
 expect(calls[0][0].spec.design.fill).toBe("#123456");
 expect(calls[1][0].spec.design.fill).toBe(draft.bubble.designs.bubble_me_2!.design.fill);
 expect(result.bubble.bodyStyle).toEqual({ bubble_me_1: { fill: "#123456" } });
});

it("renders only roles whose result changes, and every role on reset", async () => {
 const first = await recolorBubbles(source(), { me: { fill: "#000000" } });
 expect(getChangedRecolorRoles(first, { me: { fill: "#000" } })).toEqual([]);
 expect(getChangedRecolorRoles(first, { me: { fill: "#000000" }, bubble_you_2: { borderWidth: 3 } })).toEqual(["bubble_you_2"]);
 expect(getChangedRecolorRoles(first, {})).toEqual(["bubble_me_1", "bubble_me_2"]);
 expect(getChangedRecolorRoles(first, undefined)).toEqual([...recolorRoles]);
 expect(getChangedRecolorRoles(source(), {})).toEqual([...recolorRoles]);
});

it("keeps untouched uploads and the side text color when only one role is rendered", async () => {
 const draft = source();
 draft.bubble.designs.bubble_me_1!.design.textColor = "#111111";
 draft.bubble.designs.bubble_me_2!.design.textColor = "#111111";
 const first = await recolorBubbles(draft);
 const style = { bubble_me_1: { fill: "#000000" } };
 const roles = getChangedRecolorRoles(first, style);
 expect(roles).toEqual(["bubble_me_1"]);
 const full = await recolorBubbles(first, style);
 const partial = await recolorBubbles(first, style, roles, recolorRoles);
 expect(partial.colors).toEqual(full.colors);
 expect(partial.uploads.bubble_me_2![0].file).toBe(first.uploads.bubble_me_2![0].file);
 expect(partial.uploads.bubble_you_1![0].file).toBe(first.uploads.bubble_you_1![0].file);
 expect(partial.bubble.bodyStyle).toEqual(style);
});
