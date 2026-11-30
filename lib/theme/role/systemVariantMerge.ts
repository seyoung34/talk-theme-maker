import type { ThemeDraft } from "@/lib/theme/project/draft";
import { normalizeLegacyColorOverrides } from "@/lib/theme/project/legacyOverrides";
import type { SlotUploads } from "@/lib/theme/project/state";
import { fillDefaultSelections } from "@/lib/theme/role/editorState";
import { liftDraftFromPlatform, mergePlatformRoleDrafts, projectDraftToPlatform, type MergeConflict, type RoleDraft } from "@/lib/theme/role/projection";
import type { SystemTemplateMetadataRecord } from "@/lib/theme/systemTemplates/types";
import { getThemeSlots, getThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * 시스템 템플릿을 role 단위로 열기 (role 모델 단계 3a). 순수 함수.
 *
 * 서버는 bundle마다 플랫폼별 variant 행을 두고(`unique(bundle_id, platform)`), 그 구조는 바꾸지 않는다.
 * 편집기가 열 때 같은 bundle의 두 variant를 각각 슬롯 키 뷰로 만들고(`systemVariantToThemeDraft`),
 * `liftDraftFromPlatform` → `mergePlatformRoleDrafts`(2a의 AI 결과와 같은 합침 규칙)로 `RoleDraft` 하나를 만든다.
 *
 * 규칙(설계 §3.5, 단계 2a `engineResult/toRoleDraft.ts`와 같다 — 여기서 새로 만든 규칙은 없다):
 * - 값이 한쪽에만 있으면 그대로 담는다(공통 role은 채워지고, 한쪽 전용 role은 숨김으로 보존된다).
 * - 색이 서로 다르면 **활성 플랫폼 값이 정본**이고 반대 값은 기존 `shadow`에 한 번 보관한다.
 * - 후보 선택·업로드·원격 업로드 참조·말풍선 geometry·flipX가 서로 다르면 활성 값이 정본이고 `conflicts`에 보고한다
 *   (`shadow`는 색 문자열 계약이라 이 값들은 담지 못한다. 반대 variant의 원본 행은 서버에 그대로 있다).
 * - 이 함수는 입력도, 서버 행도 바꾸지 않는다.
 */

/**
 * 시스템 템플릿 variant 한 행을 편집기가 쓰는 슬롯 키 `ThemeDraft`(그 variant 플랫폼 기준)로 만든다.
 * 편집기가 시스템 템플릿을 열 때 쓰던 변환을 그대로 옮겼다(레거시 색 슬롯 정규화 포함).
 */
export function systemVariantToThemeDraft(variant: SystemTemplateMetadataRecord, previewUploads: SlotUploads): ThemeDraft {
  const normalized = normalizeLegacyColorOverrides(variant.platform, variant.overrides.colors, variant.overrides.candidateSelections, {
    templateId: variant.baseTemplateId,
    template: getThemeTemplate(variant.baseTemplateId),
    slots: getThemeSlots(variant.platform),
  });
  return {
    uploads: previewUploads,
    remoteUploadRefs: variant.overrides.uploadRefs,
    colors: normalized.colors,
    candidateSelections: normalized.candidateSelections,
    bubbleGeometry: variant.overrides.bubbleEdits.geometry ?? {},
    bubbleMarkers: variant.overrides.bubbleEdits.markers,
    bubbleInsets: variant.overrides.bubbleEdits.insets,
    bubbleStretch: variant.overrides.bubbleEdits.stretch,
    bubbleFlipX: variant.overrides.bubbleEdits.flipX ?? {},
    bubbleDesigns: variant.overrides.bubbleEdits.designs ?? {},
    bubbleDecorationSources: {},
  };
}

export type SystemVariantView = { platform: ThemePlatform; view: ThemeDraft };

export type SystemVariantMergeResult = {
  /** 두 variant를 합친 정본. 활성 플랫폼 값이 정본이다. */
  roleDraft: RoleDraft;
  /** 정본을 활성 플랫폼으로 투영한 편집 뷰(반대 variant가 채운 공통 role 값 포함). */
  view: ThemeDraft;
  /** 색 밖의 값이 달라 반대 값이 정본에 못 들어간 항목. */
  conflicts: MergeConflict[];
  /** 색이 달라 `shadow`에 반대 값을 보관한 role 수. */
  shadowedColors: number;
};

/**
 * 두 variant 뷰를 하나의 `RoleDraft`로 합친다. `active`가 정본이다.
 * 두 뷰의 플랫폼이 같으면 합칠 수 없으므로 던진다(호출하는 쪽이 항상 반대 플랫폼을 넘긴다).
 */
export function mergeSystemVariantViews(input: { templateId: ThemeTemplateId; active: SystemVariantView; other: SystemVariantView }): SystemVariantMergeResult {
  const { templateId, active, other } = input;
  if (active.platform === other.platform) throw new Error("mergeSystemVariantViews needs two different platforms");
  const activeLift = liftDraftFromPlatform(active.view, active.platform).draft;
  const otherLift = liftDraftFromPlatform(other.view, other.platform).draft;
  const merged = mergePlatformRoleDrafts(activeLift, otherLift, other.platform);
  // 불러오는 시점에 시작 선택을 채워 두면 전환이 값을 만들지 않는다(`createRoleDraftFromView`와 같은 이유).
  const roleDraft = fillDefaultSelections(merged.draft, templateId, active.platform);
  return {
    roleDraft,
    view: projectDraftToPlatform(roleDraft, active.platform).draft,
    conflicts: merged.conflicts,
    shadowedColors: Object.keys(roleDraft.shadow ?? {}).length,
  };
}
