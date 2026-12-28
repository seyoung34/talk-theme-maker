import { parseBubbleGeometryMap } from "@/lib/theme/bubbleGeometry";
import { normalizeThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import type { SlotCandidateSelections, SlotColors } from "@/lib/theme/project/state";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { aliasKeyToPlatformRole } from "@/lib/theme/role/aliases";
import { baseCandidateId } from "@/lib/theme/role/ownedId";
import {
  createEmptyRoleDraft,
  liftDraftFromPlatform,
  projectDraftToPlatform,
  type RoleDraft,
} from "@/lib/theme/role/projection";
import { isBubbleRole, roleToSlot, rolesVisibleOn, slotToRole, type CanonicalRole } from "@/lib/theme/role/registry";
import { judgeRemoteImagePair, mergeSystemVariantViews, remoteImageSize, shareSectionTitleColor, systemVariantToThemeDraft } from "@/lib/theme/role/systemVariantMerge";
import type { RemoteSlotUploads, RemoteUploadEntry, SystemTemplateMetadataRecord, ThemeEditOverrides } from "@/lib/theme/systemTemplates/types";
import type { BaseTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import { captureSystemStoreIds, projectSystemStoreDraft, type SystemStoreIds } from "@/lib/theme/role/systemStore/projection";

/**
 * 서버 시스템 템플릿 감사용 분류기 (S10-0). **읽기 전용 순수 함수**다.
 *
 * 한 bundle의 iOS/Android variant 행(DB 행 모양)을 받아 role마다 "같다 / 한쪽에만 있다 / 다르다 / 종류가 다르다 / 크기 판정 불가"로 분류하고,
 * 그 결과를 무손실 정본 모양(M2: 공통 `base` + 플랫폼별 `overrides`)으로 내놓는다. 분류는 값을 합치거나 버리지 않는다.
 * `project(compose(base, overrides[p]), p)`가 variant p의 슬롯 키 뷰(`systemVariantToThemeDraft`)와 깊은 동치여야 하고,
 * 그 검증(`roundTrip`)을 결과에 함께 담는다.
 *
 * 합침 규칙은 새로 만들지 않는다: 슬롯 키 뷰는 `systemVariantToThemeDraft`, role 키 변환은 `liftDraftFromPlatform`/`projectDraftToPlatform`,
 * 이미지 판정은 `judgeRemoteImagePair`(PR #82 `mergeSystemVariantViews`와 같은 함수), 합침 시뮬레이션은 `mergeSystemVariantViews` 자체를 쓴다.
 *
 * 입력은 바꾸지 않는다. 결과의 일부 값은 입력 객체를 참조로 공유한다(복사하지 않음). 읽기만 하는 용도다.
 * 이 모듈은 DOM·네트워크·DB를 쓰지 않는다. 결과의 `issues`·`roundTrip`·리포트에는 값 본문을 넣지 않는다(식별자·코드만).
 */

export type SystemVariantRow = {
  id: string;
  bundle_id: string;
  platform: string;
  base_template_id?: string | null;
  colors?: unknown;
  candidate_selections?: unknown;
  bubble_edits?: unknown;
  upload_refs?: unknown;
};

export type SystemBundleRow = {
  id: string;
  title?: string | null;
  status?: string | null;
  visibility?: string | null;
};

export type BundleVariantsInput = { bundle: SystemBundleRow; variants: readonly SystemVariantRow[] };

/**
 * - `same`: 두 variant 값이 role 키 공간에서 같다 → `base`.
 * - `sameAsset`: 이미지가 같은 에셋(catalog 좌표·storagePath)이지만 물리 ref(업로드 id)는 variant마다 다르다 → 물리 ref는 플랫폼별로 둔다.
 * - `onlyOne`: 두 플랫폼에 슬롯이 있는 role인데 한 variant에만 값이 있다(반대 variant가 없는 경우 포함) → 그 플랫폼 `overrides`.
 * - `platformOnly`: 한 플랫폼에만 슬롯이 있는 role(Android 전용·iOS 전용)의 값 → `base`(숨김 값 보존).
 * - `differs`: 값이 다르다 → 양쪽 `overrides`. 이미지는 PR #82 규칙(정사각·크기 다름)으로 큰 쪽을 정할 수 있으면 `detail: "larger-wins"`.
 * - `kind-mismatch`: 두 플랫폼의 슬롯 종류가 달라(말풍선 4종·`tab_background_image`: 9-patch↔일반 이미지) 값을 한 role로 합칠 수 없다 → 양쪽 `overrides`.
 * - `unresolved-size`: 이미지가 다르고 크기로도 정본을 못 정한다(크기 모름·정사각 아님·같은 크기의 다른 파일) → 양쪽 `overrides`.
 */
export type EntryClass = "same" | "sameAsset" | "onlyOne" | "platformOnly" | "differs" | "kind-mismatch" | "unresolved-size";

export type ClassBucket = "colors" | "selections" | "remoteUploadRefs" | "geometry" | "flipX" | "designs" | "legacy";

export type EntryDetail = "larger-wins" | "size-unknown" | "same-size-different-file" | "non-square";

export type ClassifiedEntry = {
  role: string;
  bucket: ClassBucket;
  class: EntryClass;
  /** 이 값을 가진 variant의 플랫폼. */
  platforms: ThemePlatform[];
  detail?: EntryDetail;
  /** role 집계에서 제외하는 후보 선택: 편집기가 열 때 채우는 시작 선택(`<role>:base`·자동 색상)이거나, 같은 role의 이미지가 달라서 선택 id가 따라 달라진 것. */
  derived?: boolean;
};

/** 심각도가 큰 순서. role 집계는 entry 중 가장 심각한 분류를 쓴다. */
export const entryClassSeverity: readonly EntryClass[] = ["same", "sameAsset", "platformOnly", "onlyOne", "kind-mismatch", "differs", "unresolved-size"];

export type CarriedValues = {
  /** geometry에서 파생되는 폐기 대상 호환값. */
  derivedBubbleLegacy: { bubbleMarkers: Record<string, unknown>; bubbleInsets: Record<string, unknown>; bubbleStretch: Record<string, unknown> };
  /** 매니페스트에 없거나 role로 올릴 수 없는 폐기 대상 값. */
  unmapped: { bucket: string; slotId: string; value: unknown; hasGeometry?: boolean }[];
};

export type RoundTripResult = {
  platform: ThemePlatform;
  /** `project(compose(base, overrides[platform]), platform)`가 variant 뷰(보관값 `carried` 제외)와 깊은 동치인가. */
  ok: boolean;
  /** 어긋난 `<ThemeDraft 필드>:<슬롯 ID>`. 값 본문은 담지 않는다. */
  mismatches: string[];
  /** 모든 `entry.id`·`storagePath`·`catalog.assetId`(와 원본 경로)가 비트 단위로 보존되었는가. */
  identityPreserved: boolean;
};

export type MergeSimulation = {
  /** 편집기가 이 플랫폼 variant를 활성으로 열었을 때(PR #82 `mergeSystemVariantViews`)의 결과. 값 본문 없음. */
  active: ThemePlatform;
  conflicts: { role: string; bucket: string; reason: string }[];
  needsResize: number;
  shadowedColors: number;
};

export type BundleClassification = {
  bundleId: string;
  title?: string;
  status?: string;
  visibility?: string;
  pairing: "both" | "android-only" | "ios-only" | "none";
  variantIds: Partial<Record<ThemePlatform, string>>;
  base: RoleDraft;
  overrides: Record<ThemePlatform, RoleDraft>;
  ids: Partial<Record<ThemePlatform, SystemStoreIds>>;
  carried: Partial<Record<ThemePlatform, CarriedValues>>;
  entries: ClassifiedEntry[];
  /** role(저장 키)별 가장 심각한 분류. `derived` entry는 제외한다. */
  roles: Partial<Record<string, EntryClass>>;
  roundTrip: Partial<Record<ThemePlatform, RoundTripResult>>;
  mergeSimulation: MergeSimulation[];
  /** 레거시 슬롯 키 정규화가 raw 행의 색을 바꾼 variant. */
  legacyNormalized: ThemePlatform[];
  /** 편집기가 열 때 시작 선택(자동 색상·기본 후보)을 채우거나 고쳐 raw 행의 후보 선택이 달라진 variant. */
  selectionsNormalized: ThemePlatform[];
  /** 같은 role의 양쪽 이미지에서, role 키로 올린 뒤 같은 업로드 id인데 내용이 다른 role 수(정본으로 합치면 한 항목으로 합류할 후보). */
  idCollisionRoles: string[];
  /** 같은 role 양쪽에 서로 다른 이미지가 있고 한쪽이라도 `catalogMetadata` 크기를 모르는 role 수. */
  sizeUnknownRoles: string[];
  /** 값 본문 없는 코드(예: `duplicate-variant:android`). */
  issues: string[];
};

const platforms: readonly ThemePlatform[] = ["android", "ios"];
const otherPlatformOf = (platform: ThemePlatform): ThemePlatform => (platform === "android" ? "ios" : "android");

const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** 키 순서와 `undefined`를 무시하는 비교용 정규형. */
export function canon(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canon);
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) out[key] = canon(value[key]);
    }
    return out;
  }
  return value;
}

const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** DB jsonb 컬럼 값을 객체로 읽는다. 객체가 아니면 `{}`이고 이슈로 남긴다. */
function readObject(value: unknown, column: string, issues: string[], variantId: string): Record<string, unknown> {
  if (value === null || value === undefined) return {};
  if (isPlainObject(value)) return value;
  issues.push(`malformed-column:${column}:${variantId}`);
  return {};
}

function toMetadataRecord(row: SystemVariantRow, platform: ThemePlatform, issues: string[]): SystemTemplateMetadataRecord {
  const bubbleEdits = readObject(row.bubble_edits, "bubble_edits", issues, row.id);
  if (row.base_template_id !== undefined && row.base_template_id !== null && row.base_template_id !== "basic") issues.push(`unsupported-base-template:${row.id}`);
  const overrides: ThemeEditOverrides["bubbleEdits"] = {
    geometry: parseBubbleGeometryMap(bubbleEdits.geometry),
    markers: (bubbleEdits.markers ?? {}) as ThemeEditOverrides["bubbleEdits"]["markers"],
    insets: (bubbleEdits.insets ?? {}) as ThemeEditOverrides["bubbleEdits"]["insets"],
    stretch: (bubbleEdits.stretch ?? {}) as ThemeEditOverrides["bubbleEdits"]["stretch"],
    flipX: (bubbleEdits.flipX ?? {}) as ThemeEditOverrides["bubbleEdits"]["flipX"],
    bodyStyle: bubbleEdits.bodyStyle as ThemeEditOverrides["bubbleEdits"]["bodyStyle"],
    designs: (bubbleEdits.designs ?? {}) as ThemeEditOverrides["bubbleEdits"]["designs"],
  };
  return {
    id: row.id,
    bundleId: row.bundle_id,
    title: "",
    baseTemplateId: "basic" as BaseTemplateId,
    platform,
    status: "draft",
    visibility: "private",
    pricingType: "free",
    tags: [],
    createdAt: 0,
    updatedAt: 0,
    overrides: {
      colors: readObject(row.colors, "colors", issues, row.id) as SlotColors,
      uploads: {},
      candidateSelections: readObject(row.candidate_selections, "candidate_selections", issues, row.id) as SlotCandidateSelections,
      bubbleEdits: overrides,
      uploadRefs: readObject(row.upload_refs, "upload_refs", issues, row.id) as RemoteSlotUploads,
    },
  };
}

type VariantView = { platform: ThemePlatform; rowId: string; view: ThemeDraft; colorsNormalized: boolean; selectionsNormalized: boolean };

// ---------------------------------------------------------------------------------------------------------------------
// role 키 공간의 버킷 접근
// ---------------------------------------------------------------------------------------------------------------------

type BucketMap = Record<string, unknown>;

function bucketMap(draft: RoleDraft, bucket: ClassBucket): BucketMap {
  switch (bucket) {
    case "colors": return draft.colors;
    case "selections": return draft.selections;
    case "remoteUploadRefs": return draft.remoteUploadRefs;
    case "geometry": return draft.bubble.geometry;
    case "flipX": return draft.bubble.flipX;
    case "designs": return draft.bubble.designs as BucketMap;
    case "legacy": return (draft.bubble.legacy ??= {}) as BucketMap;
  }
}

const buckets: readonly ClassBucket[] = ["colors", "selections", "remoteUploadRefs", "geometry", "flipX", "designs", "legacy"];

function readBucket(draft: RoleDraft | undefined, bucket: ClassBucket): BucketMap {
  if (!draft) return {};
  if (bucket === "legacy") return (draft.bubble.legacy ?? {}) as BucketMap;
  return bucketMap(draft, bucket);
}

function visibleOn(key: string, platform: ThemePlatform) {
  return rolesVisibleOn(platform).has(aliasKeyToPlatformRole(key as CanonicalRole, platform));
}

/** 두 플랫폼에 슬롯이 있는데 종류(9-patch ↔ 일반 이미지)가 다른 role인가. */
export function isKindMismatchRole(key: string): boolean {
  const android = roleToSlot(aliasKeyToPlatformRole(key as CanonicalRole, "android"), "android");
  const ios = roleToSlot(aliasKeyToPlatformRole(key as CanonicalRole, "ios"), "ios");
  return Boolean(android && ios && android.kind !== ios.kind);
}

/** `base` 위에 한 플랫폼의 `override`를 얹는다(role 키는 겹치지 않게 분류되지만 겹치면 override가 이긴다). 입력은 바꾸지 않는다. */
export function composeRoleDraft(base: RoleDraft, override: RoleDraft): RoleDraft {
  const out: RoleDraft = {
    schema: 2,
    colors: { ...base.colors, ...override.colors },
    selections: { ...base.selections, ...override.selections },
    uploads: { ...base.uploads, ...override.uploads },
    remoteUploadRefs: { ...base.remoteUploadRefs, ...override.remoteUploadRefs },
    bubble: {
      geometry: { ...base.bubble.geometry, ...override.bubble.geometry },
      flipX: { ...base.bubble.flipX, ...override.bubble.flipX },
      ...((base.bubble.bodyStyle || override.bubble.bodyStyle) ? { bodyStyle: { ...base.bubble.bodyStyle, ...override.bubble.bodyStyle } } : {}),
      designs: { ...base.bubble.designs, ...override.bubble.designs },
      decorationSources: { ...base.bubble.decorationSources, ...override.bubble.decorationSources },
    },
  };
  if (base.bubble.legacy || override.bubble.legacy) out.bubble.legacy = { ...base.bubble.legacy, ...override.bubble.legacy };
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// 라운드트립
// ---------------------------------------------------------------------------------------------------------------------

const comparedFields = ["colors", "candidateSelections", "remoteUploadRefs", "bubbleGeometry", "bubbleMarkers", "bubbleInsets", "bubbleStretch", "bubbleFlipX", "bubbleDesigns"] as const;
type ComparedField = (typeof comparedFields)[number];

/** `unmapped` 버킷 이름(`liftDraftFromPlatform`)을 `ThemeDraft` 필드로. */
const unmappedBucketField: Record<string, ComparedField | undefined> = {
  colors: "colors",
  candidateSelections: "candidateSelections",
  remoteUploadRefs: "remoteUploadRefs",
  bubbleFlipX: "bubbleFlipX",
  bubbleGeometry: "bubbleGeometry",
  bubbleMarkers: "bubbleMarkers",
  bubbleInsets: "bubbleInsets",
  bubbleStretch: "bubbleStretch",
};

function fieldMap(view: ThemeDraft, field: ComparedField): BucketMap {
  const map = view[field] as BucketMap;
  if (field !== "bubbleFlipX") return map;
  // `false`는 없는 것과 같다(정본은 `true`만 저장한다).
  return Object.fromEntries(Object.entries(map).filter(([, value]) => Boolean(value)));
}

function computeCarried(view: ThemeDraft, platform: ThemePlatform, lifted: ReturnType<typeof liftDraftFromPlatform>): CarriedValues {
  const carried: CarriedValues = { derivedBubbleLegacy: { bubbleMarkers: {}, bubbleInsets: {}, bubbleStretch: {} }, unmapped: [] };
  const unmappedKeys = new Set(lifted.unmapped.map((entry) => `${entry.bucket}\u0000${entry.slotId}`));
  for (const entry of lifted.unmapped) {
    const field = unmappedBucketField[entry.bucket];
    if (!field) continue;
    const bubbleLegacy = field === "bubbleMarkers" || field === "bubbleInsets" || field === "bubbleStretch";
    carried.unmapped.push({ bucket: entry.bucket, slotId: entry.slotId, value: (view[field] as BucketMap)[entry.slotId], ...(bubbleLegacy ? { hasGeometry: Boolean(view.bubbleGeometry[entry.slotId]) } : {}) });
  }
  for (const field of ["bubbleMarkers", "bubbleInsets", "bubbleStretch"] as const) {
    for (const [slotId, value] of Object.entries(view[field] as BucketMap)) {
      if (value === undefined || unmappedKeys.has(`${field}\u0000${slotId}`)) continue;
      const role = slotToRole({ id: slotId, platform });
      // geometry가 있는 말풍선의 markers/insets/stretch는 geometry에서 파생되는 값이라 `lift`가 저장하지 않는다.
      if (role && isBubbleRole(role) && lifted.draft.bubble.geometry[role]) carried.derivedBubbleLegacy[field][slotId] = value;
    }
  }
  return carried;
}

/** 업로드 ref의 불변 식별자: `entry.id`, `storagePath`, `catalog.assetId`(와 원본·legacy 경로). 슬롯 키 아래 위치와 함께 정렬한 문자열 목록. */
export function collectEntryIdentities(uploadRefs: RemoteSlotUploads): string[] {
  const out: string[] = [];
  for (const [slotId, entries] of Object.entries(uploadRefs)) {
    for (const entry of entries ?? []) {
      const identity = entry as RemoteUploadEntry;
      out.push(`${slotId}|id|${identity.id}`);
      if (identity.storagePath !== undefined) out.push(`${slotId}|storagePath|${identity.storagePath}`);
      if (identity.catalog?.assetId !== undefined) out.push(`${slotId}|catalog.assetId|${identity.catalog.assetId}`);
      if (identity.imageEdit?.originalStoragePath !== undefined) out.push(`${slotId}|originalStoragePath|${identity.imageEdit.originalStoragePath}`);
      if (identity.catalogMetadata?.legacyStoragePath !== undefined) out.push(`${slotId}|legacyStoragePath|${identity.catalogMetadata.legacyStoragePath}`);
    }
  }
  return out.sort();
}

function verifyRoundTrip(view: ThemeDraft, platform: ThemePlatform, carried: CarriedValues, base: RoleDraft, override: RoleDraft, ids: SystemStoreIds): RoundTripResult {
  const projected = projectSystemStoreDraft(composeRoleDraft(base, override), platform, ids);
  const carriedKeys = new Set<string>();
  for (const entry of carried.unmapped) {
    const field = unmappedBucketField[entry.bucket];
    if (field) carriedKeys.add(`${field}\u0000${entry.slotId}`);
  }
  for (const [field, map] of Object.entries(carried.derivedBubbleLegacy)) for (const slotId of Object.keys(map)) carriedKeys.add(`${field}\u0000${slotId}`);
  const mismatches: string[] = [];
  for (const field of comparedFields) {
    const expected = fieldMap(view, field);
    const actual = fieldMap(projected, field);
    for (const slotId of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
      if (carriedKeys.has(`${field}\u0000${slotId}`)) continue;
      if (!same(expected[slotId], actual[slotId])) mismatches.push(`${field}:${slotId}`);
    }
  }
  const mappedRefs = Object.fromEntries(Object.entries(view.remoteUploadRefs).filter(([slot]) => !carriedKeys.has(`remoteUploadRefs\u0000${slot}`)));
  const identityPreserved = JSON.stringify(collectEntryIdentities(mappedRefs)) === JSON.stringify(collectEntryIdentities(projected.remoteUploadRefs));
  return { platform, ok: mismatches.length === 0 && identityPreserved, mismatches: mismatches.sort(), identityPreserved };
}

// ---------------------------------------------------------------------------------------------------------------------
// 분류
// ---------------------------------------------------------------------------------------------------------------------

function toView(row: SystemVariantRow, platform: ThemePlatform, issues: string[]): VariantView | undefined {
  try {
    const record = toMetadataRecord(row, platform, issues);
    const view = systemVariantToThemeDraft(record, {});
    return {
      platform,
      rowId: row.id,
      view: normalizeThemeDraft(view),
      colorsNormalized: !same(record.overrides.colors, view.colors),
      selectionsNormalized: !same(record.overrides.candidateSelections, view.candidateSelections),
    };
  } catch {
    issues.push(`view-failed:${row.id}`);
    return undefined;
  }
}

function severityOf(entryClass: EntryClass) {
  return entryClassSeverity.indexOf(entryClass);
}

/**
 * 한 bundle의 variant 행들을 분류한다. 한쪽 variant만 있어도, variant가 없어도 동작한다.
 * 같은 플랫폼 행이 둘이면 첫 행을 쓰고 이슈로 남긴다. 알 수 없는 platform 값은 이슈로 남기고 건너뛴다.
 */
export function classifyBundleVariants(input: BundleVariantsInput): BundleClassification {
  const issues: string[] = [];
  const views: Partial<Record<ThemePlatform, VariantView>> = {};
  for (const row of input.variants) {
    if (row.platform !== "android" && row.platform !== "ios") {
      issues.push(`invalid-platform:${row.id}`);
      continue;
    }
    if (views[row.platform]) {
      issues.push(`duplicate-variant:${row.platform}:${row.id}`);
      continue;
    }
    const view = toView(row, row.platform, issues);
    if (view) views[row.platform] = view;
  }

  // iOS 행에 섹션 제목 색이 없으면 Android 값을 두 플랫폼 공용(`base`)으로 둔다. 그대로 두면 Android 전용 값이 되어
  // 저장·재구성한 뒤 iOS에서 사라진다. 원본 행은 바꾸지 않는다.
  if (views.android && views.ios) {
    const shared = shareSectionTitleColor({ android: views.android.view, ios: views.ios.view });
    views.ios = { ...views.ios, view: shared.ios };
  }

  const lifts: Partial<Record<ThemePlatform, ReturnType<typeof liftDraftFromPlatform>>> = {};
  for (const platform of platforms) {
    const view = views[platform];
    if (view) lifts[platform] = liftDraftFromPlatform(view.view, platform);
  }

  const base = createEmptyRoleDraft();
  const overrides: Record<ThemePlatform, RoleDraft> = { android: createEmptyRoleDraft(), ios: createEmptyRoleDraft() };
  for (const platform of ["android", "ios"] as const) if (lifts[platform]?.draft.bubble.bodyStyle) overrides[platform].bubble.bodyStyle = lifts[platform]!.draft.bubble.bodyStyle;
  const entries: ClassifiedEntry[] = [];
  const idCollisionRoles = new Set<string>();
  const sizeUnknownRoles = new Set<string>();

  const place = (target: RoleDraft, bucket: ClassBucket, key: string, value: unknown) => {
    bucketMap(target, bucket)[key] = value;
  };

  for (const bucket of buckets) {
    const androidMap = readBucket(lifts.android?.draft, bucket);
    const iosMap = readBucket(lifts.ios?.draft, bucket);
    for (const key of new Set([...Object.keys(androidMap), ...Object.keys(iosMap)])) {
      const a = androidMap[key];
      const i = iosMap[key];
      if (a === undefined && i === undefined) continue;
      if (a === undefined || i === undefined) {
        const platform: ThemePlatform = a === undefined ? "ios" : "android";
        const value = a === undefined ? i : a;
        const exclusive = !visibleOn(key, otherPlatformOf(platform));
        place(exclusive ? base : overrides[platform], bucket, key, value);
        entries.push({ role: key, bucket, class: exclusive ? "platformOnly" : "onlyOne", platforms: [platform] });
        continue;
      }
      if (same(a, i)) {
        place(base, bucket, key, a);
        entries.push({ role: key, bucket, class: "same", platforms: [...platforms] });
        continue;
      }
      place(overrides.android, bucket, key, a);
      place(overrides.ios, bucket, key, i);
      let entryClass: EntryClass = "differs";
      let detail: EntryDetail | undefined;
      if (bucket === "remoteUploadRefs") {
        const androidRefs = a as RemoteUploadEntry[];
        const iosRefs = i as RemoteUploadEntry[];
        if (androidRefs.some((entry) => iosRefs.some((other) => other.id === entry.id))) idCollisionRoles.add(key);
        if (isKindMismatchRole(key)) {
          entryClass = "kind-mismatch";
        } else if (androidRefs.length && iosRefs.length) {
          const verdict = judgeRemoteImagePair(
            androidRefs,
            iosRefs,
            remoteImageSize(lifts.android!.draft, key as CanonicalRole),
            remoteImageSize(lifts.ios!.draft, key as CanonicalRole),
          );
          if (verdict.verdict === "same-asset") entryClass = "sameAsset";
          else if (verdict.verdict === "larger-wins") detail = "larger-wins";
          else {
            entryClass = "unresolved-size";
            detail = verdict.sizeKnown ? (verdict.sameSize ? "same-size-different-file" : "non-square") : "size-unknown";
          }
          if (verdict.verdict === "unresolved-size" && !verdict.sizeKnown) sizeUnknownRoles.add(key);
        }
      } else if ((bucket === "geometry" || bucket === "legacy") && isKindMismatchRole(key)) {
        entryClass = "kind-mismatch";
      }
      entries.push({ role: key, bucket, class: entryClass, platforms: [...platforms], ...(detail ? { detail } : {}) });
    }
  }

  // 시작 선택(`<role>:base`·자동 색상)은 관리자가 고른 값이 아니라 편집기가 채운 기본값이라 role 집계에서 뺀다.
  // 후보 선택 id는 같은 role의 이미지가 달라지면 따라 달라진다. 이미지 분류가 정본이므로 이것도 뺀다.
  const isStartSelection = (key: string, value: unknown) => value === baseCandidateId(key) || value === autoMainPaletteCandidateId;
  const imageBothRoles = new Set(entries.filter((entry) => entry.bucket === "remoteUploadRefs" && entry.platforms.length === 2).map((entry) => entry.role));
  for (const entry of entries) {
    if (entry.bucket !== "selections") continue;
    const values = [lifts.android?.draft.selections[entry.role as CanonicalRole], lifts.ios?.draft.selections[entry.role as CanonicalRole]].filter((value) => value !== undefined);
    if (values.every((value) => isStartSelection(entry.role, value)) || (entry.class !== "same" && imageBothRoles.has(entry.role))) entry.derived = true;
  }

  const roles: Partial<Record<string, EntryClass>> = {};
  for (const entry of entries) {
    if (entry.derived) continue;
    const prior = roles[entry.role];
    if (prior === undefined || severityOf(entry.class) > severityOf(prior)) roles[entry.role] = entry.class;
  }

  if (!overrides.android.bubble.legacy || Object.keys(overrides.android.bubble.legacy).length === 0) delete overrides.android.bubble.legacy;
  if (!overrides.ios.bubble.legacy || Object.keys(overrides.ios.bubble.legacy).length === 0) delete overrides.ios.bubble.legacy;
  if (!base.bubble.legacy || Object.keys(base.bubble.legacy).length === 0) delete base.bubble.legacy;

  const carried: Partial<Record<ThemePlatform, CarriedValues>> = {};
  const roundTrip: Partial<Record<ThemePlatform, RoundTripResult>> = {};
  const ids: Partial<Record<ThemePlatform, SystemStoreIds>> = {};
  for (const platform of platforms) {
    const view = views[platform];
    const lifted = lifts[platform];
    if (!view || !lifted) continue;
    carried[platform] = computeCarried(view.view, platform, lifted);
    ids[platform] = captureSystemStoreIds(view.view, projectDraftToPlatform(composeRoleDraft(base, overrides[platform]), platform).draft);
    roundTrip[platform] = verifyRoundTrip(view.view, platform, carried[platform], base, overrides[platform], ids[platform]);
  }

  const mergeSimulation: MergeSimulation[] = [];
  if (views.android && views.ios) {
    for (const active of platforms) {
      const other = otherPlatformOf(active);
      try {
        const result = mergeSystemVariantViews({
          templateId: "basic",
          active: { platform: active, view: views[active]!.view },
          other: { platform: other, view: views[other]!.view },
        });
        mergeSimulation.push({
          active,
          conflicts: result.conflicts.map((conflict) => ({ role: conflict.role, bucket: conflict.bucket, reason: conflict.reason })),
          needsResize: result.needsResize.length,
          shadowedColors: result.shadowedColors,
        });
      } catch {
        issues.push(`merge-simulation-failed:${active}`);
      }
    }
  }

  const present = platforms.filter((platform) => views[platform]);
  return {
    bundleId: input.bundle.id,
    ...(input.bundle.title ? { title: input.bundle.title } : {}),
    ...(input.bundle.status ? { status: input.bundle.status } : {}),
    ...(input.bundle.visibility ? { visibility: input.bundle.visibility } : {}),
    pairing: present.length === 2 ? "both" : present[0] === "android" ? "android-only" : present[0] === "ios" ? "ios-only" : "none",
    variantIds: Object.fromEntries(present.map((platform) => [platform, views[platform]!.rowId])),
    base,
    overrides,
    ids,
    carried,
    entries,
    roles,
    roundTrip,
    mergeSimulation,
    legacyNormalized: present.filter((platform) => views[platform]!.colorsNormalized),
    selectionsNormalized: present.filter((platform) => views[platform]!.selectionsNormalized),
    idCollisionRoles: [...idCollisionRoles].sort(),
    sizeUnknownRoles: [...sizeUnknownRoles].sort(),
    issues,
  };
}
