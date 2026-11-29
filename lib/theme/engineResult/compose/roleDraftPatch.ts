import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { liftDraftFromPlatform, projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import type { ThemePlatform } from "@/lib/theme/types";
import type { EngineTemplateDraft } from "../toUserTemplate";
import { applyDraftPatch, composedBubblesToDraftPatch } from "./draftPatch";
import type { GeneratedBubbleSet } from "./dom/generate";

/**
 * 합성 결과(플랫폼별 말풍선 세트)를 role 정본(`RoleDraft.bubble.geometry` 등)에 반영한다(role 모델 단계 2a). 순수 함수, 호출하는 곳은 아직 없다.
 *
 * 슬롯 키 쪽 규칙(`composedBubblesToDraftPatch`/`applyDraftPatch`)은 바꾸지 않고 그대로 쓴다: 플랫폼마다 `projectDraftToPlatform`으로
 * 슬롯 키 초안을 만들고, 기존 조각을 적용한 뒤 `liftDraftFromPlatform`으로 정본에 올린다. 활성 플랫폼을 마지막에 올리므로
 * 두 플랫폼의 말풍선 그림·geometry가 다르면 활성 값이 정본이 되고 반대 값은 `shadow`에 보관된다.
 * `designs`/`decorationSources`는 role·레이어 키라서 플랫폼 구분이 없다(두 세트의 레시피 일치는 `checkComposedBubbles`가 이미 확인한다).
 */
export function composedSetsToRoleDraft(
  draft: RoleDraft,
  sets: Partial<Record<ThemePlatform, GeneratedBubbleSet>>,
  activePlatform: ThemePlatform,
): RoleDraft {
  const order = (["ios", "android"] as const).filter((platform) => platform !== activePlatform && sets[platform]).concat(sets[activePlatform] ? [activePlatform] : []);
  let next = draft;
  for (const platform of order) {
    const patch = composedBubblesToDraftPatch(sets[platform]!, platform);
    const slotDraft = projectDraftToPlatform(next, platform).draft;
    const patched = themeDraftFromTemplate(applyDraftPatch(themeDraftToTemplate(slotDraft, platform), patch), slotDraft);
    // 교체된 슬롯의 원격 업로드 참조는 새 업로드와 함께 쓸 수 없다(`applyBubbleDesignToDraft`가 지우는 것과 같다).
    for (const slotId of Object.keys(patch.uploads)) delete patched.remoteUploadRefs[slotId];
    next = liftDraftFromPlatform(patched, platform, next, { knownOtherPlatform: true }).draft;
  }
  return next;
}

/** `applyDraftPatch`가 받는 레코드 모양으로 잠깐 바꾼다. 이름·템플릿은 쓰이지 않는다. */
function themeDraftToTemplate(draft: ThemeDraft, platform: ThemePlatform): EngineTemplateDraft {
  return {
    name: "",
    templateId: "basic",
    platform,
    colors: draft.colors,
    uploads: draft.uploads,
    candidateSelections: draft.candidateSelections,
    bubbleEdits: { geometry: draft.bubbleGeometry, markers: draft.bubbleMarkers, insets: draft.bubbleInsets, stretch: draft.bubbleStretch, flipX: draft.bubbleFlipX },
    bubbleDesigns: draft.bubbleDesigns,
    bubbleDecorationSources: draft.bubbleDecorationSources,
    sourceSystemTemplateBundleId: null,
  };
}

function themeDraftFromTemplate(record: EngineTemplateDraft, original: ThemeDraft): ThemeDraft {
  return {
    ...createEmptyThemeDraft(),
    remoteUploadRefs: { ...original.remoteUploadRefs },
    colors: record.colors,
    uploads: record.uploads,
    candidateSelections: record.candidateSelections,
    bubbleGeometry: record.bubbleEdits.geometry,
    bubbleMarkers: record.bubbleEdits.markers,
    bubbleInsets: record.bubbleEdits.insets,
    bubbleStretch: record.bubbleEdits.stretch,
    bubbleFlipX: record.bubbleEdits.flipX ?? {},
    bubbleDesigns: record.bubbleDesigns ?? {},
    bubbleDecorationSources: record.bubbleDecorationSources ?? {},
  };
}
