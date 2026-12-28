import { sanitizeBodyStyleMap, type BubbleBodyStyleMap } from "@/lib/theme/engineResult/compose/bodyStyle";
import {
  bubbleGeometryToAndroidMarkers,
  bubbleGeometryToLegacyEdit,
  centeredBubbleGeometry,
  resolveBubbleGeometry,
} from "@/lib/theme/bubbleGeometry";
import { sanitizeColorSeeds, type ThemeColorSeeds } from "@/lib/theme/colorSeeds";
import type { BubbleDecorationSources, BubbleDesigns } from "@/lib/theme/bubbleBuilder";
import { createEmptyThemeDraft, normalizeThemeDraft, type PersistedThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { getPreviewColorRole, getSplitAlphaSourceRole, getUnsetColorFallbackRole, resolvePlatformPreviewColor } from "@/lib/theme/project/platformColor";
import type { SlotUploadEntry } from "@/lib/theme/project/state";
import { aliasKeyToPlatformRole, findProposedAlias, resolveAliasConflict, resolveRoleAlias, type AliasConflictInput } from "@/lib/theme/role/aliases";
import { ownedId, ownerTokenOf } from "@/lib/theme/role/ownedId";
import { isBubbleRole, isCanonicalRole, roleToSlot, rolesVisibleOn, slotToRole, type BubbleRole, type CanonicalRole } from "@/lib/theme/role/registry";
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
  themeMode?: import("@/lib/theme/themeMode").ThemeMode;
  /** AI 결과가 준 배색 재료(`ThemeDraft.colorSeeds`). 두 플랫폼이 함께 쓴다. */
  colorSeeds?: ThemeColorSeeds;
  /** Absent in legacy records; explicit operator ownership survives equal-value edits. */
  setBy?: Partial<Record<CanonicalRole, "auto" | "operator">>;
  colors: Partial<Record<CanonicalRole, string>>;
  /** `"<role>:base"`는 활성 플랫폼에서의 템플릿 기본값. 그 밖의 후보 ID는 불투명하게 통과시킨다. */
  selections: Partial<Record<CanonicalRole, string>>;
  uploads: Partial<Record<CanonicalRole, SlotUploadEntry[]>>;
  remoteUploadRefs: Partial<Record<CanonicalRole, RemoteUploadEntry[]>>;
  bubble: {
    geometry: Partial<Record<BubbleRole, BubbleGeometry>>;
    /** `true`만 저장한다(`false`는 없는 것과 같다). iOS `*_selected` 슬롯도 있어 BubbleRole로 좁히지 않는다. */
    flipX: Partial<Record<CanonicalRole, true>>;
    bodyStyle?: BubbleBodyStyleMap;
    designs: BubbleDesigns;
    decorationSources: BubbleDecorationSources;
    legacy?: Partial<Record<BubbleRole, LegacyBubbleEdit>>;
  };
  /** 별칭 충돌에서 밀려난 반대 플랫폼 값. UI에 노출하지 않는다(`resolveAliasConflict`). */
  shadow?: Partial<Record<CanonicalRole, AliasConflictInput<string>>>;
};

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
 * - `derived-at-export`: Android 내보내기가 `theme_icon`에서 파생한다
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
  ...(["main_description_pressed_color"] as const).map((role): PlatformTranslationRule => ({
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
  ...(["launcher_background", "launcher_icon", "launcher_round", "launcher_foreground"] as const).map((role): PlatformTranslationRule => ({
    id: `android-derived-at-export:${role}`,
    platform: "android",
    role,
    kind: "derived-at-export",
    via: "theme_icon",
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

const allPlatforms: readonly ThemePlatform[] = ["android", "ios"];

/**
 * 후보·업로드 ID의 소유자 접두(`<slotId>:base`, `<slotId>:upload:…` …)를 role 키로 바꾼다.
 * 접두가 어느 플랫폼의 슬롯 ID든 같은 role로 읽는다 — 두 플랫폼이 한 업로드를 공유하는 정본(엔진 결과 등)에서
 * 반대 플랫폼 슬롯 접두를 단 ID도 같은 `<role>:…`로 모이게 하려는 것이다. 슬롯 ID가 아닌 접두와 접두 없는 ID는 그대로 둔다.
 * 접두는 저장 키(확정 별칭이면 합쳐진 키) 기준이다. 플랫폼 role 기준이면 별칭 role의 기본 선택이
 * 반대 플랫폼 슬롯으로 투영될 때 알 수 없는 후보 ID가 되어 버린다.
 */
export function candidateIdToRoleKey(id: string): string {
  const token = ownerTokenOf(id);
  if (!token) return id;
  for (const platform of allPlatforms) {
    const role = slotToRole({ id: token.owner, platform });
    if (role) return ownedId(keyOf(role), token.rest);
  }
  return id;
}

/**
 * `candidateIdToRoleKey`의 반대. 접두가 role 키이고 그 role의 슬롯이 `platform`에 있으면 슬롯 ID 접두로 바꾼다.
 * 슬롯이 없으면(숨겨진 role) 그대로 둔다 — 지우거나 추측하지 않는다.
 */
export function candidateIdToSlotId(id: string, platform: ThemePlatform): string {
  const token = ownerTokenOf(id);
  // 접두는 저장 키여야 한다. 별칭 role 이름(예: iOS의 chat_button_foreground_color)이 접두면 번역하지 않고 그대로 둔다.
  if (!token || !isCanonicalRole(token.owner) || keyOf(token.owner) !== token.owner) return id;
  const role = platformRoleForKey(token.owner, platform);
  const slot = role ? roleToSlot(role, platform) : undefined;
  return slot ? ownedId(slot.id, token.rest) : id;
}

function mapEntryIds<T extends { id: string }>(entries: T[], mapId: (id: string) => string): T[] {
  let changed = false;
  const next = entries.map((entry) => {
    const id = mapId(entry.id);
    if (id === entry.id) return entry;
    changed = true;
    return { ...entry, id };
  });
  return changed ? next : entries;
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
  if (draft.themeMode === "light" || draft.themeMode === "dark") out.themeMode = draft.themeMode;
  const colorSeeds = sanitizeColorSeeds(draft.colorSeeds);
  if (colorSeeds) out.colorSeeds = colorSeeds;
  if (draft.setBy) out.setBy = { ...draft.setBy };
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

  for (const [key, value] of entries(draft.colors)) place(key, (kind) => kind === "color", (slotId) => { out.colors[slotId] = value; });
  for (const [key, value] of entries(draft.selections)) place(key, () => true, (slotId) => { out.candidateSelections[slotId] = candidateIdToSlotId(value, platform); });
  for (const [key, value] of entries(draft.uploads)) place(key, (kind) => kind !== "color", (slotId) => { out.uploads[slotId] = mapEntryIds(value, (id) => candidateIdToSlotId(id, platform)); });
  for (const [key, value] of entries(draft.remoteUploadRefs)) place(key, (kind) => kind !== "color", (slotId) => { out.remoteUploadRefs[slotId] = mapEntryIds(value, (id) => candidateIdToSlotId(id, platform)); });

  for (const [role, geometry] of entries(draft.bubble.geometry)) {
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
    if (draft.bubble.geometry[role as BubbleRole]) continue;
    place(role, (kind) => kind !== "color", (slotId) => {
      if (legacy.markers) out.bubbleMarkers[slotId] = legacy.markers;
      if (legacy.insets) out.bubbleInsets[slotId] = legacy.insets;
      if (legacy.stretch) out.bubbleStretch[slotId] = legacy.stretch;
    });
  }
  for (const [role, flip] of entries(draft.bubble.flipX)) place(role, (kind) => kind !== "color", (slotId) => { out.bubbleFlipX[slotId] = flip; });

  out.bubbleBodyStyle = sanitizeBodyStyleMap(draft.bubble.bodyStyle);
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
      bodyStyle: sanitizeBodyStyleMap(base.bubble.bodyStyle),
      designs: { ...base.bubble.designs },
      decorationSources: { ...base.bubble.decorationSources },
    },
  };
  if (base.bubble.legacy) next.bubble.legacy = { ...base.bubble.legacy };
  if (base.shadow) next.shadow = { ...base.shadow };
  return next;
}

function sameLegacyFields(a: LegacyBubbleEdit, b: LegacyBubbleEdit) {
  return JSON.stringify([a.markers, a.insets, a.stretch]) === JSON.stringify([b.markers, b.insets, b.stretch]);
}

/**
 * bucket 단위 lift. `liftDraftFromPlatform`이 한 번에 하던 일을 bucket마다 나눈 것이다.
 * 각 함수는 `base`(숨겨진 role 값을 지키는 seed의 같은 bucket)와 슬롯 키 초안의 같은 bucket만 읽는 순수 함수다.
 * 증분 lift(`incrementalLift.ts`)가 참조가 바뀐 bucket만 다시 부를 수 있게 export한다. 동작은 분리 전과 같다.
 */
export type BucketLiftResult<V> = { value: V; unmapped: UnmappedEntry[] };

/** `base` 사본에서 활성 플랫폼에서 보이는 role의 항목을 지운다. `keyFor`가 `undefined`를 주면 그 role은 건너뛴다. */
function clearVisibleEntries<V extends object>(base: V | undefined, platform: ThemePlatform, keyFor: (role: CanonicalRole) => string | undefined): V {
  const value = { ...base } as Record<string, unknown>;
  for (const role of rolesVisibleOn(platform)) {
    const key = keyFor(role);
    if (key !== undefined) delete value[key];
  }
  return value as V;
}

function liftEntries<T>(bucket: string, map: SlotMap<T>, platform: ThemePlatform, unmapped: UnmappedEntry[], write: (role: CanonicalRole, slotId: string, value: T) => void) {
  for (const [slotId, value] of Object.entries(map)) {
    if (value === undefined) continue;
    const role = slotToRole({ id: slotId, platform });
    if (!role) {
      unmapped.push({ slotId, bucket });
      continue;
    }
    write(role, slotId, value);
  }
}

const bubbleRoleKey = (role: CanonicalRole) => (isBubbleRole(role) ? role : undefined);

export function liftColorsBucket(base: RoleDraft["colors"] | undefined, src: PersistedThemeDraft["colors"], platform: ThemePlatform): BucketLiftResult<RoleDraft["colors"]> {
  const value = clearVisibleEntries(base, platform, keyOf);
  const unmapped: UnmappedEntry[] = [];
  liftEntries("colors", src, platform, unmapped, (role, _slotId, color) => { value[keyOf(role)] = color; });
  return { value, unmapped };
}

export function liftSelectionsBucket(base: RoleDraft["selections"] | undefined, src: PersistedThemeDraft["candidateSelections"], platform: ThemePlatform): BucketLiftResult<RoleDraft["selections"]> {
  const value = clearVisibleEntries(base, platform, keyOf);
  const unmapped: UnmappedEntry[] = [];
  liftEntries("candidateSelections", src, platform, unmapped, (role, _slotId, id) => { value[keyOf(role)] = candidateIdToRoleKey(id); });
  return { value, unmapped };
}

export function liftUploadsBucket(base: RoleDraft["uploads"] | undefined, src: PersistedThemeDraft["uploads"], platform: ThemePlatform): BucketLiftResult<RoleDraft["uploads"]> {
  const value = clearVisibleEntries(base, platform, keyOf);
  const unmapped: UnmappedEntry[] = [];
  liftEntries("uploads", src, platform, unmapped, (role, _slotId, entries) => { value[keyOf(role)] = mapEntryIds(entries, candidateIdToRoleKey); });
  return { value, unmapped };
}

export function liftRemoteUploadRefsBucket(base: RoleDraft["remoteUploadRefs"] | undefined, src: PersistedThemeDraft["remoteUploadRefs"], platform: ThemePlatform): BucketLiftResult<RoleDraft["remoteUploadRefs"]> {
  const value = clearVisibleEntries(base, platform, keyOf);
  const unmapped: UnmappedEntry[] = [];
  liftEntries("remoteUploadRefs", src, platform, unmapped, (role, _slotId, entries) => { value[keyOf(role)] = mapEntryIds(entries, candidateIdToRoleKey); });
  return { value, unmapped };
}

export function liftFlipXBucket(base: RoleDraft["bubble"]["flipX"] | undefined, src: NonNullable<PersistedThemeDraft["bubbleFlipX"]>, platform: ThemePlatform): BucketLiftResult<RoleDraft["bubble"]["flipX"]> {
  const value = clearVisibleEntries(base, platform, (role) => role);
  const unmapped: UnmappedEntry[] = [];
  liftEntries("bubbleFlipX", src, platform, unmapped, (role, _slotId, flip) => { if (flip) value[role] = true; });
  return { value, unmapped };
}

export function liftGeometryBucket(base: RoleDraft["bubble"]["geometry"] | undefined, src: NonNullable<PersistedThemeDraft["bubbleGeometry"]>, platform: ThemePlatform): BucketLiftResult<RoleDraft["bubble"]["geometry"]> {
  const value = clearVisibleEntries(base, platform, bubbleRoleKey);
  const unmapped: UnmappedEntry[] = [];
  liftEntries("bubbleGeometry", src, platform, unmapped, (role, slotId, geometry) => {
    if (isBubbleRole(role)) value[role] = geometry;
    else unmapped.push({ slotId, bucket: "bubbleGeometry" });
  });
  return { value, unmapped };
}

/**
 * geometry 없이 남은 옛 말풍선 편집값. 이미 geometry가 있는 role의 markers/insets/stretch는 거기서 파생된 값이라 저장하지 않으므로
 * 결과가 `geometry`(이 lift의 출력)에도 의존한다. `undefined`는 비어 있다는 뜻이다.
 */
export function liftLegacyBucket(
  base: RoleDraft["bubble"]["legacy"] | undefined,
  geometry: RoleDraft["bubble"]["geometry"],
  src: Pick<PersistedThemeDraft, "bubbleMarkers" | "bubbleInsets" | "bubbleStretch">,
  platform: ThemePlatform,
): BucketLiftResult<RoleDraft["bubble"]["legacy"]> {
  const unmapped: UnmappedEntry[] = [];
  let value = base ? clearVisibleEntries(base, platform, bubbleRoleKey) : undefined;
  const legacyByRole = new Map<BubbleRole, LegacyBubbleEdit>();
  const collect = <T,>(bucket: string, map: SlotMap<T>, field: "markers" | "insets" | "stretch") => {
    liftEntries(bucket, map, platform, unmapped, (role, slotId, fieldValue) => {
      if (!isBubbleRole(role)) return void unmapped.push({ slotId, bucket });
      if (geometry[role]) return;
      const entry = legacyByRole.get(role) ?? { platform };
      (entry as Record<string, unknown>)[field] = fieldValue;
      legacyByRole.set(role, entry);
    });
  };
  collect("bubbleMarkers", src.bubbleMarkers, "markers");
  collect("bubbleInsets", src.bubbleInsets, "insets");
  collect("bubbleStretch", src.bubbleStretch, "stretch");
  for (const [role, entry] of legacyByRole) {
    // 같은 값이면 원래 레코드의 출처 플랫폼 표시를 지키고 덮어쓰지 않는다.
    const prior = base?.[role];
    value = { ...value, [role]: prior && sameLegacyFields(prior, entry) ? prior : entry };
  }
  if (value && Object.keys(value).length === 0) value = undefined;
  return { value, unmapped };
}

/** 스칼라 메타(themeMode·colorSeeds·setBy). 슬롯 초안에 값이 있으면 그것이, 없으면 seed 값이 남는다(`assembleLiftedDraft`가 seed를 깐다). */
export type LiftedMeta = { themeMode?: "light" | "dark"; colorSeeds?: ThemeColorSeeds; setBy?: RoleDraft["setBy"] };

export function liftMeta(base: RoleDraft | undefined, src: Pick<PersistedThemeDraft, "themeMode" | "colorSeeds" | "setBy">): LiftedMeta {
  const meta: LiftedMeta = {};
  if (src.themeMode === "light" || src.themeMode === "dark") meta.themeMode = src.themeMode;
  const colorSeeds = sanitizeColorSeeds(src.colorSeeds);
  // 키가 있는데 값이 비었으면 사용자가 배경을 바꿔 비운 것이다(`draftCommands`). seed 값으로 되살리지 않는다.
  if (colorSeeds || "colorSeeds" in src) meta.colorSeeds = colorSeeds;
  if (base?.setBy || src.setBy) meta.setBy = { ...base?.setBy, ...src.setBy };
  return meta;
}

/** `assembleLiftedDraft`가 받는 bucket 결과 묶음. 증분 lift는 바뀌지 않은 bucket의 값을 이전 묶음에서 그대로 가져온다. */
export type LiftedParts = {
  meta: LiftedMeta;
  colors: RoleDraft["colors"];
  selections: RoleDraft["selections"];
  uploads: RoleDraft["uploads"];
  remoteUploadRefs: RoleDraft["remoteUploadRefs"];
  flipX: RoleDraft["bubble"]["flipX"];
  geometry: RoleDraft["bubble"]["geometry"];
  legacy: RoleDraft["bubble"]["legacy"];
  bodyStyle?: BubbleBodyStyleMap;
  designs: BubbleDesigns;
  decorationSources: BubbleDecorationSources;
  shadow: RoleDraft["shadow"];
};

export function liftDesignsBucket(src: NonNullable<PersistedThemeDraft["bubbleDesigns"]>): BubbleDesigns {
  return { ...src };
}

export function liftDecorationSourcesBucket(src: NonNullable<PersistedThemeDraft["bubbleDecorationSources"]>): BubbleDecorationSources {
  return { ...src };
}

/** seed(`base`)에서 슬롯 키와 무관하게 그대로 넘기는 값. seed가 같으면 결과도 같다. */
export function liftShadow(base: RoleDraft | undefined): RoleDraft["shadow"] {
  return base?.shadow ? { ...base.shadow } : undefined;
}

/** 모든 bucket을 처음부터 lift한다. 보고용 `unmapped`는 원래 순서(colors → … → stretch)로 모은다. */
export function liftAllBuckets(src: ThemeDraft, platform: ThemePlatform, base: RoleDraft | undefined): { parts: LiftedParts; unmapped: UnmappedEntry[] } {
  const colors = liftColorsBucket(base?.colors, src.colors, platform);
  const selections = liftSelectionsBucket(base?.selections, src.candidateSelections, platform);
  const uploads = liftUploadsBucket(base?.uploads, src.uploads, platform);
  const remoteUploadRefs = liftRemoteUploadRefsBucket(base?.remoteUploadRefs, src.remoteUploadRefs, platform);
  const flipX = liftFlipXBucket(base?.bubble.flipX, src.bubbleFlipX, platform);
  const geometry = liftGeometryBucket(base?.bubble.geometry, src.bubbleGeometry, platform);
  const legacy = liftLegacyBucket(base?.bubble.legacy, geometry.value, src, platform);
  return {
    parts: {
      meta: liftMeta(base, src),
      colors: colors.value,
      selections: selections.value,
      uploads: uploads.value,
      remoteUploadRefs: remoteUploadRefs.value,
      flipX: flipX.value,
      geometry: geometry.value,
      legacy: legacy.value,
      bodyStyle: sanitizeBodyStyleMap(src.bubbleBodyStyle),
      designs: liftDesignsBucket(src.bubbleDesigns),
      decorationSources: liftDecorationSourcesBucket(src.bubbleDecorationSources),
      shadow: liftShadow(base),
    },
    unmapped: [colors, selections, uploads, remoteUploadRefs, flipX, geometry, legacy].flatMap((result) => result.unmapped),
  };
}

/** seed 위에 bucket 결과를 얹어 `RoleDraft`를 만든다. 얕은 조립이라 bucket 수에 비례하지 않고 상수 시간이다. */
export function assembleLiftedDraft(base: RoleDraft | undefined, parts: LiftedParts): RoleDraft {
  const draft: RoleDraft = {
    ...(base ?? createEmptyRoleDraft()),
    colors: parts.colors,
    selections: parts.selections,
    uploads: parts.uploads,
    remoteUploadRefs: parts.remoteUploadRefs,
    bubble: { ...(parts.bodyStyle ? { bodyStyle: parts.bodyStyle } : {}), geometry: parts.geometry, flipX: parts.flipX, designs: parts.designs, decorationSources: parts.decorationSources },
  };
  if (parts.meta.themeMode) draft.themeMode = parts.meta.themeMode;
  if (parts.meta.colorSeeds) draft.colorSeeds = parts.meta.colorSeeds;
  else if ("colorSeeds" in parts.meta) delete draft.colorSeeds;
  if (parts.meta.setBy) draft.setBy = parts.meta.setBy;
  // iOS has no launcher slots to reset in applyDraftCommand. Release a lone
  // legacy background in the Android seed when the shared icon changes there.
  const background = base?.selections.launcher_background;
  if (background && background !== "launcher_background:base" && background === draft.selections.launcher_background
    && (draft.selections.theme_icon !== base.selections.theme_icon
      || (draft.setBy?.theme_icon === "operator" && base.setBy?.theme_icon !== "operator"))
    && (["launcher_foreground", "launcher_icon", "launcher_round"] as const)
      .every(role => !draft.selections[role] || draft.selections[role] === role + ":base")) {
    draft.selections = { ...draft.selections, launcher_background: "launcher_background:base" };
  }
  if (parts.legacy) draft.bubble.legacy = parts.legacy;
  if (parts.shadow) draft.shadow = parts.shadow;
  else delete draft.shadow;
  return draft;
}

/**
 * 활성 플랫폼 슬롯 키 초안 → 정본. `base`가 있으면 활성 플랫폼에서 보이는 role만 덮어쓰고(없는 값은 지움),
 * 나머지(숨겨진 role)는 `base` 값을 그대로 보존한다(R3). 슬롯 ID로 role을 찾지 못한 값은 `unmapped`에 보고한다.
 *
 * `opts.imageSize`를 주면 geometry 없는 옛 말풍선 값을 바로 geometry로 승격한다. 안 주면 `bubble.legacy`에 둔다.
 * 확정 별칭은 한 키라서, 활성 플랫폼의 값(없으면 비움)이 그 키를 대표한다.
 */
export function liftDraftFromPlatform(
  slotDraft: PersistedThemeDraft,
  platform: ThemePlatform,
  base?: RoleDraft,
  opts: { imageSize?: BubbleImageSize } = {},
): { draft: RoleDraft; unmapped: UnmappedEntry[] } {
  const { parts, unmapped } = liftAllBuckets(normalizeThemeDraft(slotDraft), platform, base);
  const draft = assembleLiftedDraft(base, parts);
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

export type MergeConflict = {
  bucket: "selections" | "uploads" | "remoteUploadRefs" | "geometry" | "flipX";
  role: CanonicalRole;
};

function sameUploadEntries(a: SlotUploadEntry[], b: SlotUploadEntry[]) {
  return a.length === b.length && a.every((left, index) => {
    const right = b[index]!;
    const sameFile = left.file === right.file || (left.file !== undefined && right.file !== undefined && left.file.name === right.file.name && left.file.size === right.file.size && left.file.type === right.file.type);
    return sameFile && left.id === right.id && left.source === right.source;
  });
}

/**
 * 플랫폼마다 따로 올린 정본 둘(`liftDraftFromPlatform`을 base 없이 각각 호출한 결과)을 하나로 합친다. 활성 플랫폼 값이 정본이다.
 *
 * - 한쪽에만 있는 값은 그대로 담는다. 같은 값이면 한 번만 담는다.
 * - 색이 서로 다르면(확정 별칭 P1 포함) 활성 값이 정본이고 반대 값은 `shadow`로 한 번 보관한다(`resolveAliasConflict`, 조용한 폐기 금지).
 *   `shadow`의 `role`은 반대 플랫폼에서의 role 이름이다.
 * - 색 밖의 값(후보 선택, 업로드, geometry …)이 서로 다르면 활성 값을 쓰고 `conflicts`에 보고한다. `shadow`는 색 문자열 계약이라 담지 못한다.
 *   호출하는 쪽은 합치기 전에 같은 값으로 맞추는 것이 정상이고, 남은 충돌만 사람에게 보여 준다.
 * - 입력은 바꾸지 않는다. `designs`/`decorationSources`는 role·레이어 키라 활성 값을 우선해 합친다.
 */
export function mergePlatformRoleDrafts(
  active: RoleDraft,
  other: RoleDraft,
  otherPlatform: ThemePlatform,
): { draft: RoleDraft; conflicts: MergeConflict[] } {
  const draft = cloneRoleDraft(active);
  const conflicts: MergeConflict[] = [];
  const keysOf = (a: object, b: object) => new Set([...Object.keys(a), ...Object.keys(b)]) as Set<CanonicalRole>;

  for (const key of keysOf(active.colors, other.colors)) {
    const a = active.colors[key];
    const o = other.colors[key];
    if (a === undefined) { if (o !== undefined) draft.colors[key] = o; continue; }
    if (o === undefined) continue;
    const resolved = resolveAliasConflict<string>({ role: key, value: a }, { role: aliasKeyToPlatformRole(key, otherPlatform), value: o });
    if (resolved.shadow) draft.shadow = { ...draft.shadow, [key]: resolved.shadow };
  }

  const mergeBucket = <T,>(bucket: MergeConflict["bucket"], a: Partial<Record<CanonicalRole, T>>, o: Partial<Record<CanonicalRole, T>>, into: Partial<Record<CanonicalRole, T>>, equals: (x: T, y: T) => boolean) => {
    for (const key of keysOf(a, o)) {
      const left = a[key];
      const right = o[key];
      if (left === undefined) { if (right !== undefined) into[key] = right; continue; }
      if (right !== undefined && !equals(left, right)) conflicts.push({ bucket, role: key });
    }
  };
  const json = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  mergeBucket("selections", active.selections, other.selections, draft.selections, (x, y) => x === y);
  mergeBucket("uploads", active.uploads, other.uploads, draft.uploads, sameUploadEntries);
  mergeBucket("remoteUploadRefs", active.remoteUploadRefs, other.remoteUploadRefs, draft.remoteUploadRefs, json);
  mergeBucket("geometry", active.bubble.geometry, other.bubble.geometry, draft.bubble.geometry as Partial<Record<CanonicalRole, BubbleGeometry>>, json);
  mergeBucket("flipX", active.bubble.flipX, other.bubble.flipX, draft.bubble.flipX, (x, y) => x === y);

  draft.bubble.designs = { ...other.bubble.designs, ...active.bubble.designs };
  draft.bubble.decorationSources = { ...other.bubble.decorationSources, ...active.bubble.decorationSources };
  if (other.bubble.bodyStyle || active.bubble.bodyStyle) draft.bubble.bodyStyle = { ...other.bubble.bodyStyle, ...active.bubble.bodyStyle };
  if (other.bubble.legacy) draft.bubble.legacy = { ...other.bubble.legacy, ...active.bubble.legacy };
  if (other.shadow) draft.shadow = { ...other.shadow, ...draft.shadow };
  return { draft, conflicts };
}

/**
 * 정본에서 한 role의 최종 CSS 색을 얻는다. 내보내기·프리뷰와 같은 `resolvePlatformPreviewColor`를 호출하므로
 * 대체 읽기(β)와 알파 처리가 한 곳에서만 정의된다.
 */
export function resolveProjectedColor(draft: RoleDraft, role: ThemeResourceRole, fallback: string, platform: ThemePlatform) {
  const read = (candidate: ThemeResourceRole) => draft.colors[keyOf(candidate as CanonicalRole)];
  return resolvePlatformPreviewColor((candidate) => {
    const fallbackRole = getUnsetColorFallbackRole(candidate, platform);
    return read(candidate) ?? (fallbackRole && read(fallbackRole));
  }, role, fallback, platform);
}
