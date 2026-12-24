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
/**
 * 패널에서 `적용`할 때 다시 합성해야 하는 role. 지금 초안의 색과 결과가 같은 role은 건드리지 않는다.
 * `style`이 `undefined`면 AI 원본으로 되돌리기다. 직접 올린 그림까지 원본으로 돌리므로 전부 다시 합성한다.
 */
export function getChangedRecolorRoles(draft: RoleDraft, style?: BubbleBodyStyleMap): RecolorRole[] {
  if (!style) return [...recolorRoles];
  const normalized = sanitizeBodyStyleMap(style);
  return recolorRoles.filter(role => {
    const original = draft.bubble.designs[role];
    if (!original || !draft.uploads[role]?.length) return true;
    const render = (map?: BubbleBodyStyleMap) => {
      const { fill, borderColor, borderWidth, textColor } = applyBodyStyleToDesignSpec(original, resolveBodyStyle(map, role)).design;
      return [fill.toUpperCase(), borderColor.toUpperCase(), borderWidth, textColor.toUpperCase()].join();
    };
    return render(draft.bubble.bodyStyle) !== render(normalized);
  });
}
/** Render borderless canonical artwork; Android is derived by the normal projection/export path. */
export async function recolorBubbles(draft: RoleDraft, style?: BubbleBodyStyleMap, roles: readonly RecolorRole[] = recolorRoles, textRoles: readonly RecolorRole[] = roles): Promise<RoleDraft> {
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
    view = applyBubbleDesignToDraft(view, slot, slots, { ...result, spec: { ...result.spec, design: { ...result.spec.design, syncTextColorOnApply: true } } }, draft.bubble.decorationSources, Date.now(), false);
  }
  // 글자색은 side당 하나다. 일부 role만 합성해도 전부 합성할 때처럼 그 side의 마지막 role 색을 따른다.
  for (const side of ["me", "you"] as const) {
    if (!roles.some(role => role.startsWith(`bubble_${side}_`))) continue;
    const last = textRoles.filter(role => role.startsWith(`bubble_${side}_`) && draft.bubble.designs[role]).at(-1);
    const colorSlot = slots.find(s => s.role === `chat_bubble_${side}_color`);
    if (last && colorSlot) view.colors = { ...view.colors, [colorSlot.id]: applyBodyStyleToDesignSpec(draft.bubble.designs[last]!, resolveBodyStyle(normalized, last)).design.textColor };
  }
  view.bubbleDesigns = draft.bubble.designs;
  view.bubbleBodyStyle = normalized;
  const next = liftDraftFromPlatform(view, "ios", draft).draft;
  next.bubble.bodyStyle = normalized;
  next.bubble.geometry = draft.bubble.geometry;
  return next;
}
