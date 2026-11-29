import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { liftDraftFromPlatform, projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import type { ThemePlatform } from "@/lib/theme/types";
import type { EngineTemplateDraft } from "../toUserTemplate";
import { applyDraftPatch, composedBubblesToDraftPatch } from "./draftPatch";
import type { GeneratedBubbleSet } from "./dom/generate";

/**
 * 합성 결과를 role 정본(`RoleDraft.bubble.geometry` 등)에 반영한다(role 모델 단계 2a, 결정 D). 순수 함수, 호출하는 곳은 아직 없다.
 *
 * 말풍선 그림은 플랫폼 중립이다: `renderBubbleAsset`은 artwork를 먼저 그리고 Android만 1px 9-patch 마커 테두리를 붙인다.
 * 두 플랫폼 artwork가 마커 테두리를 빼면 픽셀까지 같음을 헤드리스 Chromium에서 14개 골든 케이스 × 말풍선 4개로 실측했다
 * (geometry·캔버스 맞춤·레시피도 같음). 그래서 role당 말풍선 그림 하나(테두리 없는 artwork = **iOS 세트**) + geometry + flipX + designs가 정본이다.
 * Android 마커 테두리는 내보낼 때 붙고(`resolveAndroidNinePatchMarkers` → `exportNinePatch`), iOS @2x/@3x는 내보내기가 만든다.
 * 플랫폼을 바꿔도 말풍선을 다시 그리지 않는다.
 *
 * 슬롯 키 쪽 규칙(`composedBubblesToDraftPatch`/`applyDraftPatch`)은 바꾸지 않고 그대로 쓴다: iOS 슬롯 키 초안으로 투영하고,
 * 기존 조각을 적용한 뒤 `liftDraftFromPlatform`으로 정본에 올린다.
 * `designs`/`decorationSources`는 role·레이어 키라서 플랫폼 구분이 없다.
 */
export function composedBubblesToRoleDraft(draft: RoleDraft, set: GeneratedBubbleSet): RoleDraft {
  // Android 세트의 그림은 마커 테두리가 붙은 9-patch라 정본이 될 수 없다.
  if (set.bubbles.some((bubble) => bubble.asset.platform !== "ios")) throw new Error("말풍선 정본은 테두리 없는 iOS 세트에서 만들어야 합니다.");
  const platform = "ios" as const;
  const patch = composedBubblesToDraftPatch(set, platform);
  const slotDraft = projectDraftToPlatform(draft, platform).draft;
  const patched = themeDraftFromTemplate(applyDraftPatch(themeDraftToTemplate(slotDraft, platform), patch), slotDraft);
  // 교체된 슬롯의 원격 업로드 참조는 새 업로드와 함께 쓸 수 없다(`applyBubbleDesignToDraft`가 지우는 것과 같다).
  for (const slotId of Object.keys(patch.uploads)) delete patched.remoteUploadRefs[slotId];
  return liftDraftFromPlatform(patched, platform, draft).draft;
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
