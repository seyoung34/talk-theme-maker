import { applyBubbleDesignToDraft } from "@/lib/theme/project/applyBubbleDesign";
import { liftDraftFromPlatform, projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { getThemeSlots } from "@/lib/theme/templates";
import type { GeneratedBubbleSet } from "./dom/generate";

/** Merge borderless iOS artwork into the canonical role draft. */
export function composedBubblesToRoleDraft(draft: RoleDraft, set: GeneratedBubbleSet): RoleDraft {
  if (set.bubbles.some((bubble) => bubble.asset.platform !== "ios")) throw new Error("말풍선 정본은 테두리 없는 iOS 세트에서 만들어야 합니다.");
  const slots = getThemeSlots("ios");
  let view = projectDraftToPlatform(draft, "ios").draft;
  for (const bubble of set.bubbles) {
    const slot = slots.find((candidate) => candidate.role === bubble.role);
    if (!slot) throw new Error(`ios 슬롯에 ${bubble.role}이(가) 없습니다.`);
    // Engine composition replaces the slot's generated artwork, rather than appending it.
    view = { ...view, uploads: { ...view.uploads } };
    delete view.uploads[slot.id];
    const spec = set.recipes[bubble.side];
    view = applyBubbleDesignToDraft(view, slot, slots, { spec, asset: bubble.asset, warnings: [] }, set.decorationSources[bubble.side], spec.updatedAt, false);
  }
  view.bubbleDecorationSources = { ...draft.bubble.decorationSources, ...view.bubbleDecorationSources };
  for (const side of ["me", "you"] as const) Object.assign(view.bubbleDecorationSources, set.decorationSources[side]);
  return liftDraftFromPlatform(view, "ios", draft).draft;
}
