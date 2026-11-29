import {
  bubbleGeometryToAndroidMarkers,
  bubbleGeometryToLegacyEdit,
  centeredBubbleGeometry,
  resolveBubbleGeometry,
} from "@/lib/theme/bubbleGeometry";
import type { BubbleDecorationSources, BubbleDesigns } from "@/lib/theme/bubbleBuilder";
import { createEmptyThemeDraft, normalizeThemeDraft, type PersistedThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { getPreviewColorRole, getSplitAlphaSourceRole, resolvePlatformPreviewColor } from "@/lib/theme/project/platformColor";
import type { SlotUploadEntry } from "@/lib/theme/project/state";
import { aliasKeyToPlatformRole, findProposedAlias, resolveAliasConflict, resolveRoleAlias } from "@/lib/theme/role/aliases";
import { isBubbleRole, roleToSlot, rolesVisibleOn, slotToRole, type BubbleRole, type CanonicalRole } from "@/lib/theme/role/registry";
import type { RemoteUploadEntry } from "@/lib/theme/systemTemplates/types";
import type { BubbleGeometry, Insets, Markers, StretchPoint, ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";

/**
 * 구버전(geometry가 없는) 말풍선 편집값. 그림 크기를 알기 전에는 geometry로 바꿀 수 없어
 * 원래 필드 그대로 임시 보관한다. `platform`은 어느 플랫폼 레코드에서 왔는지 기록한다
 * (`resolveBubbleGeometry`가 플랫폼에 따라 읽는 필드가 다르다).
 */
export type LegacyBubbleEdit = {
  platform: ThemePlatform;
  markers?: Markers;
  insets?: Insets;
  stretch?: StretchPoint;
};

/**
 * role 키 정본. 슬롯 ID는 저장하지 않는다(R1). 한쪽 플랫폼에만 있는 role도 같은 맵에 들어가며,
 * 활성 플랫폼은 값을 바꾸지 않고 `projectDraftToPlatform`/`liftDraftFromPlatform`의 인자로만 쓰인다.
 *
 * 키는 `resolveRoleAlias`를 거친 role이다(확정 별칭은 한 키로 합쳐진다).
 */
export type RoleDraft = {
  schema: 2;
  colors: Partial<Record<CanonicalRole, string>>;
  /** `"<role>:base"`는 활성 플랫폼에서의 템플릿 기본값. 그 밖의 후보 ID는 불투명하게 통과시킨다. */
  selections: Partial<Record<CanonicalRole, string>>;
  uploads: Partial<Record<CanonicalRole, SlotUploadEntry[]>>;
  remoteUploadRefs: Partial<Record<CanonicalRole, RemoteUploadEntry[]>>;
  bubble: {
    geometry: Partial<Record<BubbleRole, BubbleGeometry>>;
    /** `true`만 저장한다(`false`는 없는 것과 같다). iOS `*_selected` 슬롯도 있어 BubbleRole로 좁히지 않는다. */
    flipX: Partial<Record<CanonicalRole, true>>;
    designs: BubbleDesigns;
    decorationSources: BubbleDecorationSources;
    legacy?: Partial<Record<BubbleRole, LegacyBubbleEdit>>;
  };
  /**
   * 정본과 다른 값을 가진 플랫폼의 값(UI에 노출하지 않는다). `projectDraftToPlatform(draft, p)`는 `shadow[p]`에 키가 있으면
   * 정본 대신 그 값을 쓴다(`null` = 그 플랫폼에는 값이 없다). 같은 role인데 두 플랫폼 값이 다를 때(확정 별칭 충돌, 엔진이 플랫폼별로 따로 만든 에셋)
   * 활성 플랫폼 값이 정본이 되고 반대 값이 여기 한 번 보관된다(`resolveAliasConflict`, 조용한 폐기 금지).
   */
  shadow?: Partial<Record<ThemePlatform, PlatformShadow>>;
};

/** `null`은 "이 플랫폼에는 값이 없다(정본을 쓰지 않는다)"는 명시다. 값이 없는데 정본이 있을 때만 필요하다. */
type ShadowBucket<K extends string, T> = Partial<Record<K, T | null>>;

export type PlatformShadow = {
  colors?: ShadowBucket<CanonicalRole, string>;
  selections?: ShadowBucket<CanonicalRole, string>;
  uploads?: ShadowBucket<CanonicalRole, SlotUploadEntry[]>;
  remoteUploadRefs?: ShadowBucket<CanonicalRole, RemoteUploadEntry[]>;
  geometry?: ShadowBucket<BubbleRole, BubbleGeometry>;
  flipX?: ShadowBucket<CanonicalRole, true>;
};

type BucketName = keyof PlatformShadow;
const bucketNames: readonly BucketName[] = ["colors", "selections", "uploads", "remoteUploadRefs", "geometry", "flipX"];
type AnyMap = Partial<Record<string, unknown>>;

function canonicalBucket(draft: RoleDraft, bucket: BucketName): AnyMap {
  switch (bucket) {
    case "geometry": return draft.bubble.geometry;
    case "flipX": return draft.bubble.flipX;
    default: return draft[bucket];
  }
}

function sameUploadEntries(a: SlotUploadEntry[], b: SlotUploadEntry[]) {
  if (a.length !== b.length) return false;
  return a.every((left, index) => {
    const right = b[index]!;
    const sameFile = left.file === right.file || (left.file !== undefined && right.file !== undefined && left.file.name === right.file.name && left.file.size === right.file.size && left.file.type === right.file.type);
    return sameFile && left.id === right.id && left.source === right.source && JSON.stringify([left.catalog, left.imageEdit]) === JSON.stringify([right.catalog, right.imageEdit]);
  });
}

const bucketEquals: Record<BucketName, (a: never, b: never) => boolean> = {
  colors: (a, b) => a === b,
  selections: (a, b) => a === b,
  flipX: (a, b) => a === b,
  uploads: (a: SlotUploadEntry[], b: SlotUploadEntry[]) => sameUploadEntries(a, b),
  remoteUploadRefs: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  geometry: (a, b) => JSON.stringify(a) === JSON.stringify(b),
} as Record<BucketName, (a: never, b: never) => boolean>;

/** 그 플랫폼이 실제로 보게 되는 값: `shadow[platform]`에 키가 있으면 그 값(`null`은 없음), 아니면 정본. */
function effectiveBuckets(draft: RoleDraft, platform: ThemePlatform): Record<BucketName, AnyMap> {
  const out = {} as Record<BucketName, AnyMap>;
  for (const bucket of bucketNames) {
    const merged: AnyMap = { ...canonicalBucket(draft, bucket) };
    const shadow = (draft.shadow?.[platform]?.[bucket] ?? {}) as AnyMap;
    for (const [key, value] of Object.entries(shadow)) {
      if (value === null || value === undefined) delete merged[key];
      else merged[key] = value;
    }
    out[bucket] = merged;
  }
  return out;
}

function removeShadow(draft: RoleDraft, platform: ThemePlatform, bucket: BucketName, key: string) {
  const bucketMap = draft.shadow?.[platform]?.[bucket] as AnyMap | undefined;
  if (!bucketMap || !(key in bucketMap)) return;
  delete bucketMap[key];
  if (Object.keys(bucketMap).length === 0) delete draft.shadow![platform]![bucket];
  if (Object.keys(draft.shadow![platform]!).length === 0) delete draft.shadow![platform];
  if (Object.keys(draft.shadow!).length === 0) delete draft.shadow;
}

function setShadow(draft: RoleDraft, platform: ThemePlatform, bucket: BucketName, key: string, value: unknown) {
  draft.shadow ??= {};
  const forPlatform = (draft.shadow[platform] ??= {});
  const bucketMap = ((forPlatform as Record<string, AnyMap>)[bucket] ??= {});
  bucketMap[key] = value;
}

export function createEmptyRoleDraft(): RoleDraft {
  return {
    schema: 2,
    colors: {},
    selections: {},
    uploads: {},
    remoteUploadRefs: {},
    bubble: { geometry: {}, flipX: {}, designs: {}, decorationSources: {} },
  };
}

/** 그림 크기(9-patch 1px 테두리를 뺀 artwork 픽셀). 모르면 `undefined`. */
export type BubbleImageSize = (role: BubbleRole) => { width: number; height: number } | undefined;

/**
 * β 번역 규칙의 유일한 정의 표. 별칭이 아니라 규칙으로 다루는 것들이다.
 * 값 계산은 `platformColor.ts`의 함수를 호출해서 얻고 여기서 다시 구현하지 않는다.
 *
 * - `read-substitute`: iOS에 슬롯이 없어 다른 role의 값을 대신 읽는다(`getPreviewColorRole`).
 * - `split-alpha`: iOS가 알파를 전용 슬롯에 따로 담는다(`getSplitAlphaSourceRole`).
 * - `derived-at-export`: Android 내보내기가 `launcher_background`에서 파생한다
 *   (`android/export.ts`의 `shouldDeriveAndroidLauncherRole`). 초안 값은 그대로다.
 */
export type PlatformTranslationRule = {
  id: string;
  platform: ThemePlatform;
  role: CanonicalRole;
  kind: "read-substitute" | "split-alpha" | "derived-at-export";
  via: CanonicalRole;
};

export const platformTranslationRules: readonly PlatformTranslationRule[] = [
  ...(["main_description_pressed_color", "main_section_title_color"] as const).map((role): PlatformTranslationRule => ({
    id: `ios-read-substitute:${role}`,
    platform: "ios",
    role,
    kind: "read-substitute",
    via: getPreviewColorRole(role, "ios") as CanonicalRole,
  })),
  ...(["main_body_cell_pressed_color", "main_body_cell_border_color"] as const).map((role): PlatformTranslationRule => ({
    id: `ios-split-alpha:${role}`,
    platform: "ios",
    role,
    kind: "split-alpha",
    via: getSplitAlphaSourceRole(role, "ios") as CanonicalRole,
  })),
  ...(["launcher_icon", "launcher_round", "launcher_foreground"] as const).map((role): PlatformTranslationRule => ({
    id: `android-derived-at-export:${role}`,
    platform: "android",
    role,
    kind: "derived-at-export",
    via: "launcher_background",
  })),
];

export type OmittedRole = {
  role: CanonicalRole;
  reason: "no-slot" | "kind-mismatch" | "needs-human";
  /** 이 role을 다루는 β 규칙(`platformTranslationRules`)이 있으면 그 id. */
  rule?: string;
};

export type UnmappedEntry = { slotId: string; bucket: string };

type SlotMap<T> = Record<string, T | undefined>;

function platformRoleForKey(key: CanonicalRole, platform: ThemePlatform): CanonicalRole | undefined {
  const role = aliasKeyToPlatformRole(key, platform);
  return rolesVisibleOn(platform).has(role) ? role : undefined;
}

function keyOf(role: CanonicalRole): CanonicalRole {
  return resolveRoleAlias(role).canonical;
}

const baseSuffix = ":base";

// 기본 후보 토큰은 저장 키(확정 별칭이면 합쳐진 키) 기준이다. 플랫폼 role 기준이면 별칭 role의 기본 선택이
// 반대 플랫폼 슬롯으로 투영될 때 알 수 없는 후보 ID가 되어 버린다.
function selectionToRole(selection: string, slotId: string, key: CanonicalRole) {
  return selection === `${slotId}${baseSuffix}` ? `${key}${baseSuffix}` : selection;
}

function selectionToSlot(selection: string, slotId: string, key: CanonicalRole) {
  return selection === `${key}${baseSuffix}` ? `${slotId}${baseSuffix}` : selection;
}

/**
 * 정본 → 활성 플랫폼 슬롯 키 초안. 출력은 현재 `ThemeDraft` 모양이라 편집 UI·미리보기·내보내기는 바뀌지 않는다.
 *
 * `ctx.imageSize`를 주면 geometry에서 markers/insets/stretch를 파생해 같이 쓴다(`bubbleGeometryToLegacyEdit`).
 * 주지 않으면 geometry만 쓴다. 내보내기는 이미 geometry를 우선한다.
 * 이 플랫폼에 쓸 곳이 없는 값은 지우지 않고 `omitted`에 보고한다(R5).
 */
export function projectDraftToPlatform(
  draft: RoleDraft,
  platform: ThemePlatform,
  ctx: { imageSize?: BubbleImageSize } = {},
): { draft: ThemeDraft; omitted: OmittedRole[] } {
  const out = createEmptyThemeDraft();
  const omittedByRole = new Map<CanonicalRole, OmittedRole>();

  const omit = (key: CanonicalRole, reason: OmittedRole["reason"]) => {
    if (omittedByRole.has(key)) return;
    const roles = [key, aliasKeyToPlatformRole(key, platform)];
    const rule = platformTranslationRules.find((candidate) => candidate.platform === platform && roles.includes(candidate.role));
    const needsHuman = reason === "no-slot" && (findProposedAlias(key) !== undefined);
    omittedByRole.set(key, { role: key, reason: needsHuman ? "needs-human" : reason, ...(rule ? { rule: rule.id } : {}) });
  };

  const place = (key: CanonicalRole, accepts: (kind: "image" | "ninepatch" | "color") => boolean, write: (slotId: string, role: CanonicalRole) => void) => {
    const role = platformRoleForKey(key, platform);
    const slot = role ? roleToSlot(role, platform) : undefined;
    if (!role || !slot) return omit(key, "no-slot");
    if (!accepts(slot.kind)) return omit(key, "kind-mismatch");
    write(slot.id, role);
  };

  const entries = <T,>(map: Partial<Record<CanonicalRole, T>>) =>
    (Object.entries(map) as [CanonicalRole, T | undefined][]).filter((entry): entry is [CanonicalRole, T] => entry[1] !== undefined);

  // 그 플랫폼의 값은 `shadow[platform]`이 정본을 덮어쓴 결과다(`effectiveBuckets`).
  const view = effectiveBuckets(draft, platform);
  const viewEntries = <T,>(bucket: BucketName) => entries(view[bucket] as Partial<Record<CanonicalRole, T>>);

  for (const [key, value] of viewEntries<string>("colors")) place(key, (kind) => kind === "color", (slotId) => { out.colors[slotId] = value; });
  for (const [key, value] of viewEntries<string>("selections")) place(key, () => true, (slotId) => { out.candidateSelections[slotId] = selectionToSlot(value, slotId, key); });
  for (const [key, value] of viewEntries<SlotUploadEntry[]>("uploads")) place(key, (kind) => kind !== "color", (slotId) => { out.uploads[slotId] = value; });
  for (const [key, value] of viewEntries<RemoteUploadEntry[]>("remoteUploadRefs")) place(key, (kind) => kind !== "color", (slotId) => { out.remoteUploadRefs[slotId] = value; });

  for (const [role, geometry] of viewEntries<BubbleGeometry>("geometry")) {
    place(role, (kind) => kind !== "color", (slotId) => {
      out.bubbleGeometry[slotId] = geometry;
      const size = ctx.imageSize?.(role as BubbleRole);
      if (!size) return;
      const legacy = bubbleGeometryToLegacyEdit(geometry, size.width, size.height);
      out.bubbleMarkers[slotId] = legacy.markers;
      out.bubbleInsets[slotId] = legacy.insets;
      out.bubbleStretch[slotId] = legacy.stretch;
    });
  }
  for (const [role, legacy] of entries(draft.bubble.legacy ?? {})) {
    if (view.geometry[role]) continue;
    place(role, (kind) => kind !== "color", (slotId) => {
      if (legacy.markers) out.bubbleMarkers[slotId] = legacy.markers;
      if (legacy.insets) out.bubbleInsets[slotId] = legacy.insets;
      if (legacy.stretch) out.bubbleStretch[slotId] = legacy.stretch;
    });
  }
  for (const [role, flip] of viewEntries<true>("flipX")) place(role, (kind) => kind !== "color", (slotId) => { out.bubbleFlipX[slotId] = flip; });

  out.bubbleDesigns = { ...draft.bubble.designs };
  out.bubbleDecorationSources = { ...draft.bubble.decorationSources };

  return { draft: out, omitted: [...omittedByRole.values()] };
}

function cloneRoleDraft(base: RoleDraft | undefined): RoleDraft {
  if (!base) return createEmptyRoleDraft();
  const next: RoleDraft = {
    ...base,
    colors: { ...base.colors },
    selections: { ...base.selections },
    uploads: { ...base.uploads },
    remoteUploadRefs: { ...base.remoteUploadRefs },
    bubble: {
      geometry: { ...base.bubble.geometry },
      flipX: { ...base.bubble.flipX },
      designs: { ...base.bubble.designs },
      decorationSources: { ...base.bubble.decorationSources },
    },
  };
  if (base.bubble.legacy) next.bubble.legacy = { ...base.bubble.legacy };
  if (base.shadow) {
    next.shadow = {};
    for (const platform of Object.keys(base.shadow) as ThemePlatform[]) {
      const copy: Record<string, AnyMap> = {};
      for (const [bucket, map] of Object.entries(base.shadow[platform] ?? {})) copy[bucket] = { ...map };
      next.shadow[platform] = copy as PlatformShadow;
    }
  }
  return next;
}

function sameLegacyFields(a: LegacyBubbleEdit, b: LegacyBubbleEdit) {
  return JSON.stringify([a.markers, a.insets, a.stretch]) === JSON.stringify([b.markers, b.insets, b.stretch]);
}

function keyVisibleOn(key: CanonicalRole, platform: ThemePlatform) {
  return platformRoleForKey(key, platform) !== undefined;
}

/**
 * 한 플랫폼이 가진 값(`incoming`, 없으면 `undefined`)을 정본에 쓴다. 이 플랫폼의 값이 정본이 되고, 반대 플랫폼이 지금 보던 값이
 * 다르면 `shadow`로 한 번 옮겨 보관한다(`resolveAliasConflict`, 조용한 폐기 금지). 같으면 shadow는 없다.
 *
 * 반대 플랫폼에 값이 없던 경우(`undefined`)는 기본적으로 "값을 모른다"로 보고 정본을 공유한다. 두 플랫폼을 모두 아는 호출
 * (`knownOtherPlatform`)에서만 "그 플랫폼에는 값이 없다"(`null`)를 명시한다.
 */
function assignPlatformValue(draft: RoleDraft, bucket: BucketName, key: CanonicalRole, platform: ThemePlatform, incoming: unknown, knownOtherPlatform: boolean) {
  const other: ThemePlatform = platform === "android" ? "ios" : "android";
  const canonical = canonicalBucket(draft, bucket);
  const otherShadow = draft.shadow?.[other]?.[bucket] as AnyMap | undefined;
  const hasMarker = otherShadow !== undefined && key in otherShadow;
  const otherCurrent = (hasMarker ? otherShadow[key] : canonical[key]) ?? undefined;

  removeShadow(draft, platform, bucket, key);
  const set = (value: unknown) => { if (value === undefined) delete canonical[key]; else canonical[key] = value; };

  if (!keyVisibleOn(key, other)) {
    set(incoming);
    removeShadow(draft, other, bucket, key);
    return;
  }
  const equals = bucketEquals[bucket] as (a: unknown, b: unknown) => boolean;
  const resolved = resolveAliasConflict<unknown>(
    { role: key, value: incoming },
    { role: key, value: otherCurrent },
    (a, b) => (a === undefined || b === undefined ? a === b : equals(a, b)),
  );
  set(resolved.value);
  if (!resolved.shadow) return void removeShadow(draft, other, bucket, key);
  if (otherCurrent !== undefined || hasMarker || knownOtherPlatform) setShadow(draft, other, bucket, key, otherCurrent ?? null);
  else removeShadow(draft, other, bucket, key);
}

/**
 * 활성 플랫폼 슬롯 키 초안 → 정본. `base`가 있으면 활성 플랫폼에서 보이는 role만 덮어쓰고(없는 값은 지움),
 * 나머지(숨겨진 role)는 `base` 값을 그대로 보존한다(R3). 슬롯 ID로 role을 찾지 못한 값은 `unmapped`에 보고한다.
 *
 * 활성 플랫폼 값이 정본이 된다. 반대 플랫폼이 `base`에서 보던 값이 다르면 `shadow`로 옮겨 그 플랫폼 투영이 그대로 유지된다
 * (`assignPlatformValue`). 확정 별칭은 한 키라서 이 규칙이 별칭 충돌에도 그대로 적용된다.
 *
 * `opts.imageSize`를 주면 geometry 없는 옛 말풍선 값을 바로 geometry로 승격한다. 안 주면 `bubble.legacy`에 둔다.
 * `opts.knownOtherPlatform`은 `base`가 반대 플랫폼의 값을 빠짐없이 담고 있을 때(엔진 결과 합치기) 켠다.
 */
export function liftDraftFromPlatform(
  slotDraft: PersistedThemeDraft,
  platform: ThemePlatform,
  base?: RoleDraft,
  opts: { imageSize?: BubbleImageSize; knownOtherPlatform?: boolean } = {},
): { draft: RoleDraft; unmapped: UnmappedEntry[] } {
  const src = normalizeThemeDraft(slotDraft);
  const draft = cloneRoleDraft(base);
  const incoming = createEmptyRoleDraft();
  const unmapped: UnmappedEntry[] = [];

  const lift = <T,>(bucket: string, map: SlotMap<T>, write: (role: CanonicalRole, slotId: string, value: T) => void) => {
    for (const [slotId, value] of Object.entries(map)) {
      if (value === undefined) continue;
      const role = slotToRole({ id: slotId, platform });
      if (!role) {
        unmapped.push({ slotId, bucket });
        continue;
      }
      write(role, slotId, value);
    }
  };

  lift("colors", src.colors, (role, _slotId, value) => { incoming.colors[keyOf(role)] = value; });
  lift("candidateSelections", src.candidateSelections, (role, slotId, value) => { incoming.selections[keyOf(role)] = selectionToRole(value, slotId, keyOf(role)); });
  lift("uploads", src.uploads, (role, _slotId, value) => { incoming.uploads[keyOf(role)] = value; });
  lift("remoteUploadRefs", src.remoteUploadRefs, (role, _slotId, value) => { incoming.remoteUploadRefs[keyOf(role)] = value; });
  lift("bubbleFlipX", src.bubbleFlipX, (role, _slotId, value) => { if (value) incoming.bubble.flipX[role] = true; });
  lift("bubbleGeometry", src.bubbleGeometry, (role, slotId, value) => {
    if (isBubbleRole(role)) incoming.bubble.geometry[role] = value;
    else unmapped.push({ slotId, bucket: "bubbleGeometry" });
  });

  // 활성 플랫폼에서 보이는 role은 슬롯 초안이 정본이다. 없는 값은 정본에서 지운다.
  const priorLegacy = base?.bubble.legacy;
  for (const role of rolesVisibleOn(platform)) {
    const key = keyOf(role);
    for (const bucket of bucketNames) {
      if (bucket === "geometry" && !isBubbleRole(role)) continue;
      assignPlatformValue(draft, bucket, key, platform, canonicalBucket(incoming, bucket)[key], opts.knownOtherPlatform === true);
    }
    if (isBubbleRole(role) && draft.bubble.legacy) delete draft.bubble.legacy[role];
  }

  const legacyByRole = new Map<BubbleRole, LegacyBubbleEdit>();
  const collectLegacy = <T,>(bucket: string, map: SlotMap<T>, field: "markers" | "insets" | "stretch") => {
    lift(bucket, map, (role, slotId, value) => {
      // geometry가 있으면 이 필드들은 거기서 파생된 값이다. 저장하지 않는다.
      if (!isBubbleRole(role)) return void unmapped.push({ slotId, bucket });
      if (incoming.bubble.geometry[role]) return;
      const entry = legacyByRole.get(role) ?? { platform };
      (entry as Record<string, unknown>)[field] = value;
      legacyByRole.set(role, entry);
    });
  };
  collectLegacy("bubbleMarkers", src.bubbleMarkers, "markers");
  collectLegacy("bubbleInsets", src.bubbleInsets, "insets");
  collectLegacy("bubbleStretch", src.bubbleStretch, "stretch");
  for (const [role, entry] of legacyByRole) {
    // 같은 값이면 원래 레코드의 출처 플랫폼 표시를 지키고 덮어쓰지 않는다.
    const prior = priorLegacy?.[role];
    draft.bubble.legacy = { ...draft.bubble.legacy, [role]: prior && sameLegacyFields(prior, entry) ? prior : entry };
  }
  if (draft.bubble.legacy && Object.keys(draft.bubble.legacy).length === 0) delete draft.bubble.legacy;

  draft.bubble.designs = { ...src.bubbleDesigns };
  draft.bubble.decorationSources = { ...src.bubbleDecorationSources };

  return { draft: opts.imageSize ? promoteLegacyBubbleGeometry(draft, opts.imageSize) : draft, unmapped };
}

/**
 * `bubble.legacy`를 geometry로 승격한다. 그림 크기를 아는 첫 렌더/내보내기 시점에 호출한다.
 * 크기를 모르는 role은 그대로 `legacy`에 남는다. 입력은 바꾸지 않는다.
 *
 * Android 마커 → geometry는 stretch 구간(span 2 초과분)과 가장자리 1px를 잃을 수 있다
 * (`bubbleGeometry.test.ts`/`projection.test.ts`가 알려진 예외로 고정한다).
 */
export function promoteLegacyBubbleGeometry(draft: RoleDraft, imageSize: BubbleImageSize): RoleDraft {
  const legacy = draft.bubble.legacy;
  if (!legacy) return draft;
  const next = cloneRoleDraft(draft);
  const remaining: Partial<Record<BubbleRole, LegacyBubbleEdit>> = {};
  for (const [role, entry] of Object.entries(legacy) as [BubbleRole, LegacyBubbleEdit][]) {
    const size = imageSize(role);
    if (!size) {
      remaining[role] = entry;
      continue;
    }
    const centered = centeredBubbleGeometry(size.width, size.height);
    next.bubble.geometry[role] = resolveBubbleGeometry({
      platform: entry.platform === "android" && entry.markers ? "android" : "ios",
      markers: entry.markers,
      insets: entry.insets,
      stretch: entry.stretch,
      fallbackMarkers: bubbleGeometryToAndroidMarkers(centered, size.width, size.height),
      fallbackInsets: centered.contentInsets,
      fallbackStretch: centered.stretch,
      width: size.width,
      height: size.height,
    });
  }
  if (Object.keys(remaining).length) next.bubble.legacy = remaining;
  else delete next.bubble.legacy;
  return next;
}

/**
 * 정본에서 한 role의 최종 CSS 색을 얻는다. 내보내기·프리뷰와 같은 `resolvePlatformPreviewColor`를 호출하므로
 * 대체 읽기(β)와 알파 처리가 한 곳에서만 정의된다.
 */
export function resolveProjectedColor(draft: RoleDraft, role: ThemeResourceRole, fallback: string, platform: ThemePlatform) {
  const colors = effectiveBuckets(draft, platform).colors as Partial<Record<CanonicalRole, string>>;
  return resolvePlatformPreviewColor((candidate) => colors[keyOf(candidate as CanonicalRole)], role, fallback, platform);
}
