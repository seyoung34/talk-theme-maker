import { describe, expect, it, vi } from "vitest";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
import { createBubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder/geometry";
import { recolorBubbles, canRecolorBubbles, recolorRoles } from "./recolorBubbles";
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
 it("guards missing or integrated inputs and missing layer files", async () => {
   expect(canRecolorBubbles(createEmptyRoleDraft())).toBe(false);
   const draft = source();
   draft.bubble.designs.bubble_me_1!.design.decorations = [{ id: "missing", offsetX: 0, offsetY: 0, scale: 1, flipX: false }];
   expect(canRecolorBubbles(draft)).toBe(false);
   await expect(recolorBubbles(draft)).rejects.toThrow();
 });
});
