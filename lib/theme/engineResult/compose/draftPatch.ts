import { getBubbleVariantGeometry, getIosBubbleGeometry, type BubbleDecorationSources, type BubbleDesigns } from "@/lib/theme/bubbleBuilder";
import type { SlotCandidateSelections, SlotUploads } from "@/lib/theme/project/state";
import { getThemeSlots } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import type { UserTemplateBubbleEdits } from "@/lib/theme/userTemplates";
import type { EngineTemplateDraft } from "../toUserTemplate";
import type { GeneratedBubbleSet } from "./dom/generate";

/**
 * 합성 결과 한 플랫폼분 → `EngineTemplateDraft`(= `UserTemplateRecord` 초안)에 덮어쓸 조각(합치기 3-3). 순수 함수, 호출하는 곳은 아직 없다.
 *
 * `ProjectImporterClient.applyBubbleDesign`이 슬롯 하나에 하던 일을 슬롯 4개에 그대로 한다: 업로드 추가·선택, 마커·인셋·늘림점(Android 에셋이 가진 것),
 * 공통 기하(`getIosBubbleGeometry(getBubbleVariantGeometry(...))`), `bubbleDesigns[role]`, 장식 원본(레이어 id 기준). 빌더가 만든 그림은 이미 원하는 방향이라 반전은 비운다.
 * 엔진이 `bubble-material`로 건너뛴 슬롯이라 기존 업로드·선택이 없다. 호출한 쪽이 이 조각을 draft에 합친다(`applyDraftPatch`).
 */
export type BubbleDraftPatch = {
  uploads: SlotUploads;
  candidateSelections: SlotCandidateSelections;
  bubbleEdits: UserTemplateBubbleEdits;
  bubbleDesigns: BubbleDesigns;
  bubbleDecorationSources: BubbleDecorationSources;
};

export function composedBubblesToDraftPatch(set: GeneratedBubbleSet, platform: ThemePlatform): BubbleDraftPatch {
  const slots = getThemeSlots(platform);
  const patch: BubbleDraftPatch = {
    uploads: {},
    candidateSelections: {},
    bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} },
    bubbleDesigns: {},
    bubbleDecorationSources: {},
  };
  for (const bubble of set.bubbles) {
    const slot = slots.find((item) => item.role === bubble.role);
    if (!slot) throw new Error(`${platform} 슬롯에 ${bubble.role}이(가) 없습니다.`);
    const spec = set.recipes[bubble.side];
    const uploadId = `${slot.id}:bubble-builder:${spec.familyId}:${spec.updatedAt}:${bubble.variant}`;
    patch.uploads[slot.id] = [{ id: uploadId, file: bubble.file, source: "user" }];
    patch.candidateSelections[slot.id] = uploadId;
    if (bubble.asset.markers) patch.bubbleEdits.markers[slot.id] = bubble.asset.markers;
    if (bubble.asset.insets) patch.bubbleEdits.insets[slot.id] = bubble.asset.insets;
    if (bubble.asset.stretch) patch.bubbleEdits.stretch[slot.id] = bubble.asset.stretch;
    const geometry = getIosBubbleGeometry(getBubbleVariantGeometry(spec.design, bubble.variant));
    patch.bubbleEdits.geometry[slot.id] = { stretch: geometry.stretch, contentInsets: geometry.insets };
    patch.bubbleDesigns[bubble.role] = spec;
  }
  // 장식 원본은 레이어 id가 key다. 같은 쪽(me/you)의 first·group 레이어를 모두 둔다: 레시피가 둘 다 가리킨다.
  for (const side of ["me", "you"] as const) Object.assign(patch.bubbleDecorationSources, set.decorationSources[side]);
  return patch;
}

/** 조각을 draft에 합친다. draft의 다른 슬롯 값은 건드리지 않는다. */
export function applyDraftPatch(draft: EngineTemplateDraft, patch: BubbleDraftPatch): EngineTemplateDraft {
  return {
    ...draft,
    uploads: { ...draft.uploads, ...patch.uploads },
    candidateSelections: { ...draft.candidateSelections, ...patch.candidateSelections },
    bubbleEdits: {
      geometry: { ...draft.bubbleEdits.geometry, ...patch.bubbleEdits.geometry },
      markers: { ...draft.bubbleEdits.markers, ...patch.bubbleEdits.markers },
      insets: { ...draft.bubbleEdits.insets, ...patch.bubbleEdits.insets },
      stretch: { ...draft.bubbleEdits.stretch, ...patch.bubbleEdits.stretch },
      flipX: { ...draft.bubbleEdits.flipX },
    },
    bubbleDesigns: { ...draft.bubbleDesigns, ...patch.bubbleDesigns },
    bubbleDecorationSources: { ...draft.bubbleDecorationSources, ...patch.bubbleDecorationSources },
  };
}
