import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { SystemTemplateMergeConflict, SystemTemplateMergeResize } from "@/lib/theme/project/draft";
import { normalizeLegacyColorOverrides } from "@/lib/theme/project/legacyOverrides";
import { inheritAndroidSectionTitle } from "@/lib/theme/project/iosSectionTitle";
import type { SlotUploads } from "@/lib/theme/project/state";
import { fillDefaultSelections } from "@/lib/theme/role/editorState";
import { liftDraftFromPlatform, mergePlatformRoleDrafts, projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { isBubbleRole, type BubbleRole, type CanonicalRole } from "@/lib/theme/role/registry";
import type { RemoteUploadEntry, SystemTemplateMetadataRecord } from "@/lib/theme/systemTemplates/types";
import { getThemeSlots, getThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleGeometry, ThemePlatform } from "@/lib/theme/types";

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
 * - 이미지(원격 ref)는 role 단위로: 같은 에셋이면 하나, 둘 다 크기를 알고 정사각이며 크기가 다르면 **큰 쪽이 정본**(`needsResize` 기록),
 *   그 밖에는 활성 이미지가 정본이다.
 * - 정본에 못 들어간 반대 값(`shadow`에 못 담는 색 밖의 값)은 `conflicts`로 돌려준다. 호출하는 쪽이 상태에 남긴다(사라진 사실을 숨기지 않는다).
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
    bubbleBodyStyle: variant.overrides.bubbleEdits.bodyStyle,
    bubbleDesigns: variant.overrides.bubbleEdits.designs ?? {},
    bubbleDecorationSources: {},
  };
}

export type SystemVariantView = { platform: ThemePlatform; view: ThemeDraft };

export type SystemVariantMergeResult = {
  /** 두 variant를 합친 정본. 활성 플랫폼 값이 정본이다(정사각 이미지가 반대쪽이 더 크면 그 이미지 단위만 반대쪽 것). */
  roleDraft: RoleDraft;
  /** 정본을 활성 플랫폼으로 투영한 편집 뷰(반대 variant가 채운 공통 role 값 포함). */
  view: ThemeDraft;
  /** 반대 variant의 값이 정본에 못 들어가고 버려진 항목(색은 `shadow`에 남으므로 여기 없다). 오류가 아니라 두 플랫폼 값이 다르다는 기록이다. 안내는 `systemTemplateMergeNotice`가 정한다. */
  conflicts: SystemTemplateMergeConflict[];
  /** 정본이 더 큰 정사각 이미지라 반대 플랫폼 크기로는 줄여야 하는 role. */
  needsResize: SystemTemplateMergeResize[];
  /** 색이 달라 `shadow`에 반대 값을 보관한 role 수. */
  shadowedColors: number;
};

/** 두 variant 뷰에서 iOS에만 비어 있는 섹션 제목 색을 Android 값으로 채운다. 합치기와 저장용 분류가 같은 결과를 내도록 함께 쓴다. */
export function shareSectionTitleColor(views: Record<ThemePlatform, ThemeDraft>): Record<ThemePlatform, ThemeDraft> {
  return { android: views.android, ios: inheritAndroidSectionTitle(views.ios, views.android) };
}

export type ImageSize = { width: number; height: number };
type RoleMap<T> = Partial<Record<CanonicalRole, T>>;

/**
 * 같은 에셋 판정. 시스템 variant의 원격 ref에는 sha256이 없어서 catalog 좌표(assetId·revision·variantKey)나 storagePath가 같은 것을 같은 에셋으로 본다.
 * (2a `engineResult/toRoleDraft`는 매니페스트 sha256+바이트 수로 판정한다. 같은 규칙을 이 데이터가 가진 식별자로 옮긴 것이다.)
 */
function sameRemoteEntry(a: RemoteUploadEntry, b: RemoteUploadEntry) {
  if (a.catalog && b.catalog) return a.catalog.assetId === b.catalog.assetId && a.catalog.revision === b.catalog.revision && a.catalog.variantKey === b.catalog.variantKey;
  return Boolean(a.storagePath) && a.storagePath === b.storagePath;
}

export function sameRemoteUnit(a: RemoteUploadEntry[], b: RemoteUploadEntry[]) {
  return a.length === b.length && a.every((entry, index) => sameRemoteEntry(entry, b[index]!));
}

/**
 * 같은 그림의 사본인가. 저장은 variant마다 새 업로드 id와 자기 접두 경로로 바이트를 복사하고 catalog 에셋 id도 업로드 id에서 만든다.
 * 그래서 양쪽에 같은 파일을 넣어도 좌표·경로는 절대 같아지지 않는다. 내용 해시가 없으므로 이름·종류·바이트 수(아는 경우 픽셀 크기까지)로 본다
 * (`mergePlatformRoleDrafts`가 업로드 파일을 비교하는 기준과 같다). 자르기 등으로 고친 그림은 원본 정보까지 같아야 한다.
 */
function sameRemoteContent(a: RemoteUploadEntry, b: RemoteUploadEntry) {
  if (!(a.size > 0) || a.size !== b.size || a.fileName !== b.fileName || a.mimeType !== b.mimeType) return false;
  if (a.imageEdit?.originalName !== b.imageEdit?.originalName || a.imageEdit?.originalSize !== b.imageEdit?.originalSize) return false;
  const [metaA, metaB] = [a.catalogMetadata, b.catalogMetadata];
  return !metaA || !metaB || (metaA.width === metaB.width && metaA.height === metaB.height);
}

const sameRemotePicture = (a: RemoteUploadEntry[], b: RemoteUploadEntry[]) =>
  a.length === b.length && a.every((entry, index) => sameRemoteEntry(entry, b[index]!) || sameRemoteContent(entry, b[index]!));

/** 그 role의 대표 ref(선택된 항목, 없으면 첫 항목)의 크기. `catalogMetadata`가 없으면(legacy storagePath ref) 모른다. */
export function remoteImageSize(draft: RoleDraft, role: CanonicalRole): ImageSize | undefined {
  const refs = draft.remoteUploadRefs[role];
  if (!refs?.length) return undefined;
  const selected = draft.selections[role];
  const entry = refs.find((candidate) => candidate.id === selected) ?? refs[0]!;
  const meta = entry.catalogMetadata;
  return meta && meta.width > 0 && meta.height > 0 ? { width: meta.width, height: meta.height } : undefined;
}

export type RemoteImagePairVerdict =
  | { verdict: "same-asset" }
  | { verdict: "larger-wins"; sizeA: ImageSize; sizeO: ImageSize; otherIsLarger: boolean }
  | { verdict: "unresolved-size"; sizeKnown: boolean; sameSize: boolean };

/**
 * 같은 role에 양쪽 모두 원격 이미지가 있을 때의 판정. `mergeSystemVariantViews`와 시스템 템플릿 감사(`systemStore/classify`)가
 * 같은 규칙을 쓰도록 한 곳에 둔다. 같은 에셋이면 하나, 둘 다 정사각이고 크기가 다르면 큰 쪽이 정본, 그 밖에는 판정 불가다.
 */
export function judgeRemoteImagePair(a: RemoteUploadEntry[], o: RemoteUploadEntry[], sizeA: ImageSize | undefined, sizeO: ImageSize | undefined): RemoteImagePairVerdict {
  if (sameRemotePicture(a, o)) return { verdict: "same-asset" };
  if (sizeA && sizeO && sizeA.width === sizeA.height && sizeO.width === sizeO.height && sizeA.width !== sizeO.width) {
    return { verdict: "larger-wins", sizeA, sizeO, otherIsLarger: sizeO.width > sizeA.width };
  }
  return { verdict: "unresolved-size", sizeKnown: Boolean(sizeA && sizeO), sameSize: Boolean(sizeA && sizeO && sizeA.width === sizeO.width && sizeA.height === sizeO.height) };
}

const hasImage = (draft: RoleDraft, role: CanonicalRole) => Boolean(draft.uploads[role]?.length || draft.remoteUploadRefs[role]?.length);
const bubbleGeometry = (draft: RoleDraft) => draft.bubble.geometry as RoleMap<BubbleGeometry>;
const hasBubbleValues = (draft: RoleDraft, role: CanonicalRole) =>
  Boolean(bubbleGeometry(draft)[role] || draft.bubble.flipX[role] || draft.bubble.legacy?.[role as BubbleRole]);

function setOrDelete<T>(from: RoleMap<T>, to: RoleMap<T>, role: CanonicalRole) {
  if (from[role] === undefined) delete to[role];
  else to[role] = from[role];
}

/** 이 role의 이미지 단위(업로드·원격 ref·선택, 말풍선이면 geometry·반전·옛 편집값 포함)를 `from`에서 `to`로 옮긴다. 없으면 지운다. */
function moveImageUnit(from: RoleDraft, to: RoleDraft, role: CanonicalRole) {
  setOrDelete(from.uploads, to.uploads, role);
  setOrDelete(from.remoteUploadRefs, to.remoteUploadRefs, role);
  setOrDelete(from.selections, to.selections, role);
  if (!isBubbleRole(role)) return;
  setOrDelete(bubbleGeometry(from), bubbleGeometry(to), role);
  setOrDelete(from.bubble.flipX, to.bubble.flipX, role);
  const legacy = { ...to.bubble.legacy };
  if (from.bubble.legacy?.[role]) legacy[role] = from.bubble.legacy[role];
  else delete legacy[role];
  if (Object.keys(legacy).length) to.bubble.legacy = legacy;
  else delete to.bubble.legacy;
}

function dropImageUnit(draft: RoleDraft, role: CanonicalRole) {
  delete draft.uploads[role];
  delete draft.remoteUploadRefs[role];
  delete draft.selections[role];
}

function dropBubbleValues(draft: RoleDraft, role: CanonicalRole) {
  delete bubbleGeometry(draft)[role];
  delete draft.bubble.flipX[role];
  if (!draft.bubble.legacy?.[role as BubbleRole]) return;
  const legacy = { ...draft.bubble.legacy };
  delete legacy[role as BubbleRole];
  if (Object.keys(legacy).length) draft.bubble.legacy = legacy;
  else delete draft.bubble.legacy;
}

/**
 * 두 variant 뷰를 하나의 `RoleDraft`로 합친다. `active`가 정본이다.
 * 두 뷰의 플랫폼이 같으면 합칠 수 없으므로 던진다(호출하는 쪽이 항상 반대 플랫폼을 넘긴다).
 *
 * 이미지는 합치기 전에 role 단위로 정리한다(2a `engineResult/toRoleDraft`의 결정 D와 같은 규칙):
 * - 같은 에셋(`sameRemoteEntry`)이거나 같은 그림의 사본(`sameRemoteContent`)이면 하나만 남긴다.
 * - 다르지만 둘 다 `catalogMetadata` 크기를 알고 정사각이며 크기가 다르면 **큰 쪽이 정본**이다. 줄이는 일은 하지 않고 `needsResize`에 남긴다.
 * - 그 밖에(크기를 모름·정사각 아님·같은 크기의 다른 파일) 활성 이미지를 남기고 `conflicts`에 `unresolved-size`로 남긴다.
 * 말풍선 geometry·반전·옛 편집값은 그림에 속한다: 활성 variant에 그림이 있는데 값이 없으면, 두 그림이 같거나 크기가 같다고 확인될 때만 반대 값을 채운다.
 */
export function mergeSystemVariantViews(input: { templateId: ThemeTemplateId; active: SystemVariantView; other: SystemVariantView }): SystemVariantMergeResult {
  const { templateId, active, other } = input;
  if (active.platform === other.platform) throw new Error("mergeSystemVariantViews needs two different platforms");
  const views = shareSectionTitleColor(active.platform === "ios" ? { ios: active.view, android: other.view } : { ios: other.view, android: active.view });
  const activeLift = liftDraftFromPlatform(views[active.platform], active.platform).draft;
  const otherLift = liftDraftFromPlatform(views[other.platform], other.platform).draft;
  const conflicts: SystemTemplateMergeConflict[] = [];
  const needsResize: SystemTemplateMergeResize[] = [];
  const note = (role: CanonicalRole, bucket: SystemTemplateMergeConflict["bucket"], reason: SystemTemplateMergeConflict["reason"]) =>
    conflicts.push({ role, bucket, otherPlatform: other.platform, reason });

  const sameAssetRoles = new Set<CanonicalRole>();
  const sameSizeRoles = new Set<CanonicalRole>();
  const imageRoles = new Set([...Object.keys(activeLift.remoteUploadRefs), ...Object.keys(otherLift.remoteUploadRefs)] as CanonicalRole[]);
  for (const role of imageRoles) {
    const a = activeLift.remoteUploadRefs[role];
    const o = otherLift.remoteUploadRefs[role];
    if (!a?.length || !o?.length) continue; // 한쪽에만 있으면 합침 규칙(값 채우기)이 처리한다.
    const sizeA = remoteImageSize(activeLift, role);
    const sizeO = remoteImageSize(otherLift, role);
    const judged = judgeRemoteImagePair(a, o, sizeA, sizeO);
    if (judged.verdict === "same-asset") {
      // 같은 에셋: 선택·업로드는 활성 것이 정본이다. 반대쪽 이미지 단위만 지운다.
      sameAssetRoles.add(role);
      dropImageUnit(otherLift, role);
      continue;
    }
    if (judged.verdict === "unresolved-size" && judged.sameSize) sameSizeRoles.add(role);
    if (judged.verdict === "larger-wins") {
      const { otherIsLarger } = judged;
      const canonical = otherIsLarger ? { platform: other.platform, ...judged.sizeO } : { platform: active.platform, ...judged.sizeA };
      const target = otherIsLarger ? { platform: active.platform, ...judged.sizeA } : { platform: other.platform, ...judged.sizeO };
      if (otherIsLarger) moveImageUnit(otherLift, activeLift, role);
      dropImageUnit(otherLift, role);
      // 크기가 다른 그림의 말풍선 값은 서로 대응하지 않는다. 활성이 더 큰 경우 반대 값은 버려지므로 사실을 남긴다.
      if (!otherIsLarger && hasBubbleValues(otherLift, role)) note(role, "geometry", "bubble-size-mismatch");
      dropBubbleValues(otherLift, role);
      needsResize.push({ role, canonical, target });
      continue;
    }
    // 크기를 모르거나 정사각이 아니거나 같은 크기의 다른 파일: 활성 이미지를 남기고 반대 이미지는 정본에 없다는 사실을 남긴다.
    dropImageUnit(otherLift, role);
    note(role, "remoteUploadRefs", "unresolved-size");
  }

  // 말풍선 값은 그림에 속한다. 활성에 그림이 있는데 값이 없으면 같은 그림(또는 같은 크기)에서 온 반대 값만 채운다.
  const bubbleKeys = new Set([
    ...(Object.keys(bubbleGeometry(otherLift)) as CanonicalRole[]),
    ...(Object.keys(otherLift.bubble.flipX) as CanonicalRole[]),
    ...(Object.keys(otherLift.bubble.legacy ?? {}) as CanonicalRole[]),
  ]);
  for (const role of bubbleKeys) {
    if (!isBubbleRole(role) || hasBubbleValues(activeLift, role) || !hasBubbleValues(otherLift, role)) continue;
    if (!hasImage(activeLift, role)) continue; // 활성에 그림이 없으면 반대 그림이 함께 채워지므로 값도 같이 간다.
    if (sameAssetRoles.has(role) || sameSizeRoles.has(role)) continue;
    dropBubbleValues(otherLift, role);
    note(role, "geometry", "bubble-size-mismatch");
  }

  const merged = mergePlatformRoleDrafts(activeLift, otherLift, other.platform);
  for (const conflict of merged.conflicts) note(conflict.role, conflict.bucket, "differs");
  // 불러오는 시점에 시작 선택을 채워 두면 전환이 값을 만들지 않는다(`createRoleDraftFromView`와 같은 이유).
  const roleDraft = fillDefaultSelections(merged.draft, templateId, active.platform);
  return {
    roleDraft,
    view: projectDraftToPlatform(roleDraft, active.platform).draft,
    conflicts,
    needsResize,
    shadowedColors: Object.keys(roleDraft.shadow ?? {}).length,
  };
}
