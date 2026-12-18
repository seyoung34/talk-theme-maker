import { generateBubbleAsset } from "@/lib/theme/bubbleBuilder/render";
import { getBubbleVariantDecorationLayers } from "@/lib/theme/bubbleBuilder/geometry";
import { applyBubbleDesignToDraft } from "@/lib/theme/project/applyBubbleDesign";
import { projectDraftToPlatform, liftDraftFromPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { getThemeSlots } from "@/lib/theme/templates";
import { applyBodyStyleToDesignSpec, resolveBodyStyle, sanitizeBodyStyleMap, type BubbleBodyStyleMap } from "../bodyStyle";

export const recolorRoles = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const;
type RecolorRole = (typeof recolorRoles)[number];
export function canRecolorBubbles(draft?: RoleDraft, roles: readonly RecolorRole[] = recolorRoles): boolean {
  return Boolean(draft && roles.every(role => {
    const spec = draft.bubble.designs[role];
    return spec?.design.variants && (["first", "group"] as const).every(v => getBubbleVariantDecorationLayers(spec, v).every(layer => draft.bubble.decorationSources[layer.id]));
  }));
}
/** Render borderless canonical artwork; Android is derived by the normal projection/export path. */
export async function recolorBubbles(draft: RoleDraft, style?: BubbleBodyStyleMap, roles: readonly RecolorRole[] = recolorRoles): Promise<RoleDraft> {
  if (!canRecolorBubbles(draft, roles)) throw new Error("분리 합성 말풍선 원본이 없습니다.");
  const normalized = sanitizeBodyStyleMap(style);
  const slots = getThemeSlots("ios");
  let view = projectDraftToPlatform(draft, "ios").draft;
  for (const role of roles) {
    const original = draft.bubble.designs[role]!;
    const spec = applyBodyStyleToDesignSpec(original, resolveBodyStyle(normalized, role));
    const result = await generateBubbleAsset({ spec, platform: "ios", variant: role.endsWith("1") ? "first" : "group", decorationFiles: draft.bubble.decorationSources });
    const slot = slots.find(s => s.role === role)!;
    view = { ...view, uploads: { ...view.uploads, [slot.id]: [] } };
    view = applyBubbleDesignToDraft(view, slot, slots, { ...result, spec: { ...result.spec, design: { ...result.spec.design, syncTextColorOnApply: true } } }, draft.bubble.decorationSources, Date.now());
  }
  view.bubbleDesigns = draft.bubble.designs;
  view.bubbleBodyStyle = normalized;
  const next = liftDraftFromPlatform(view, "ios", draft).draft;
  next.bubble.bodyStyle = normalized;
  next.bubble.geometry = draft.bubble.geometry;
  return next;
}
