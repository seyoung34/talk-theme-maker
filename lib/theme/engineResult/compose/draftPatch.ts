import type { BubbleDecorationSources, BubbleDesigns } from "@/lib/theme/bubbleBuilder";
import { createEmptyThemeDraft } from "@/lib/theme/project/draft";
import { applyBubbleDesignToDraft } from "@/lib/theme/project/applyBubbleDesign";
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
  let draft = createEmptyThemeDraft();
  for (const bubble of set.bubbles) {
    const slot = slots.find((item) => item.role === bubble.role);
    if (!slot) throw new Error(`${platform} 슬롯에 ${bubble.role}이(가) 없습니다.`);
    const spec = set.recipes[bubble.side];
    draft = applyBubbleDesignToDraft(draft, slot, slots, { spec, asset: bubble.asset, warnings: [] }, set.decorationSources[bubble.side], spec.updatedAt, false);
  }
  // 장식 원본은 레이어 id가 key다. 같은 쪽(me/you)의 first·group 레이어를 모두 둔다: 레시피가 둘 다 가리킨다.
  for (const side of ["me", "you"] as const) Object.assign(draft.bubbleDecorationSources, set.decorationSources[side]);
  return {
    uploads: draft.uploads, candidateSelections: draft.candidateSelections,
    bubbleEdits: { geometry: draft.bubbleGeometry, markers: draft.bubbleMarkers, insets: draft.bubbleInsets, stretch: draft.bubbleStretch, flipX: draft.bubbleFlipX },
    bubbleDesigns: draft.bubbleDesigns, bubbleDecorationSources: draft.bubbleDecorationSources,
  };
}

/** 조각을 draft에 합친다. draft의 다른 슬롯 값은 건드리지 않는다. */
export function applyDraftPatch(draft: EngineTemplateDraft, patch: BubbleDraftPatch): EngineTemplateDraft {
  const replaced = new Set(Object.keys(patch.uploads));
  const keepOtherSlots = <T,>(values: Partial<Record<string, T>>) => Object.fromEntries(Object.entries(values).filter(([id]) => !replaced.has(id))) as Partial<Record<string, T>>;
  return {
    ...draft,
    uploads: { ...draft.uploads, ...patch.uploads },
    candidateSelections: { ...draft.candidateSelections, ...patch.candidateSelections },
    bubbleEdits: {
      geometry: { ...keepOtherSlots(draft.bubbleEdits.geometry), ...patch.bubbleEdits.geometry },
      markers: { ...keepOtherSlots(draft.bubbleEdits.markers), ...patch.bubbleEdits.markers },
      insets: { ...keepOtherSlots(draft.bubbleEdits.insets), ...patch.bubbleEdits.insets },
      stretch: { ...keepOtherSlots(draft.bubbleEdits.stretch), ...patch.bubbleEdits.stretch },
      flipX: { ...keepOtherSlots(draft.bubbleEdits.flipX ?? {}), ...patch.bubbleEdits.flipX },
    },
    bubbleDesigns: { ...draft.bubbleDesigns, ...patch.bubbleDesigns },
    bubbleDecorationSources: { ...draft.bubbleDecorationSources, ...patch.bubbleDecorationSources },
  };
}
