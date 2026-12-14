import { ownedId } from "@/lib/theme/role/ownedId";
import { getBubbleDecorationLayers, getBubbleVariantGeometry, getIosBubbleGeometry, type GeneratedBubbleDesign } from "@/lib/theme/bubbleBuilder";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import type { ThemeDraft } from "./draft";

/** Apply one builder result without mutating the current editor draft. */
export function applyBubbleDesignToDraft(draft: ThemeDraft, slot: ThemeAssetSlot, slots: readonly ThemeAssetSlot[], result: GeneratedBubbleDesign, files: Partial<Record<string, File>>, generatedAt: number, syncTextColor = true): ThemeDraft {
  if (result.asset.role !== slot.role) throw new Error("선택한 말풍선 슬롯과 생성 결과가 일치하지 않습니다.");
  const uploadId = ownedId(slot, "bubble-builder", result.spec.familyId, generatedAt, result.asset.variant);
  const next: ThemeDraft = {
    ...draft, uploads: { ...draft.uploads }, remoteUploadRefs: { ...draft.remoteUploadRefs },
    candidateSelections: { ...draft.candidateSelections }, bubbleGeometry: { ...draft.bubbleGeometry },
    bubbleMarkers: { ...draft.bubbleMarkers }, bubbleInsets: { ...draft.bubbleInsets },
    bubbleStretch: { ...draft.bubbleStretch }, bubbleFlipX: { ...draft.bubbleFlipX },
    bubbleDesigns: { ...draft.bubbleDesigns, [slot.role]: result.spec },
    bubbleDecorationSources: { ...draft.bubbleDecorationSources }, colors: { ...draft.colors },
  };
  const previousId = draft.candidateSelections[slot.id];
  const previousGeometry = draft.bubbleGeometry[slot.id];
  if (previousId && previousGeometry) {
    for (const [owner, entries] of Object.entries(next.uploads)) {
      if (!entries?.some((entry) => entry.id === previousId && entry.source !== "admin" && entry.source !== "template")) continue;
      next.uploads[owner] = entries.map((entry) => entry.id === previousId && entry.source !== "admin" && entry.source !== "template"
        ? { ...entry, bubbleGeometryByRole: { ...entry.bubbleGeometryByRole, [slot.role]: previousGeometry } }
        : entry);
    }
  }
  next.uploads[slot.id] = [...(next.uploads[slot.id] ?? []), { id: uploadId, file: result.asset.file, source: "user" }];
  delete next.remoteUploadRefs[slot.id];
  next.candidateSelections[slot.id] = uploadId;
  delete next.bubbleMarkers[slot.id]; delete next.bubbleInsets[slot.id]; delete next.bubbleStretch[slot.id];
  delete next.bubbleGeometry[slot.id]; delete next.bubbleFlipX[slot.id];
  if (result.asset.markers) next.bubbleMarkers[slot.id] = result.asset.markers;
  if (result.asset.insets) next.bubbleInsets[slot.id] = result.asset.insets;
  if (result.asset.stretch) next.bubbleStretch[slot.id] = result.asset.stretch;
  const geometry = getIosBubbleGeometry(getBubbleVariantGeometry(result.spec.design, result.asset.variant));
  next.bubbleGeometry[slot.id] = { stretch: geometry.stretch, contentInsets: geometry.insets };
  if (syncTextColor && result.spec.design.syncTextColorOnApply) {
    const colorRole = result.spec.side === "me" ? "chat_bubble_me_color" : "chat_bubble_you_color";
    const colorSlot = slots.find((item) => item.role === colorRole);
    if (colorSlot) next.colors[colorSlot.id] = result.spec.design.textColor;
  }
  const previous = draft.bubbleDesigns[slot.role];
  const layers = result.spec.design.decorations ?? [];
  const ids = new Set(layers.map((layer) => layer.id));
  // Engine variants can still be referenced by the paired slot; keep their source files.
  if (previous && !previous.design.variants) for (const layer of getBubbleDecorationLayers(previous)) if (!ids.has(layer.id)) delete next.bubbleDecorationSources[layer.id];
  delete next.bubbleDecorationSources[result.spec.familyId];
  for (const layer of layers) if (files[layer.id]) next.bubbleDecorationSources[layer.id] = files[layer.id];
  return next;
}
