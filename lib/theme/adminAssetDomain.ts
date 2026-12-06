import type { BubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder";
import { parseBubbleGeometryMap } from "@/lib/theme/bubbleGeometry";
import type { BubbleGeometry, Insets, Markers, StretchPoint, ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";
import { inferLegacyThemeAssetKind, inferThemeAssetKind, type ThemeAssetKind } from "@/lib/theme/assetKind";
import type { CatalogAssetSelection } from "@/lib/theme/assetCatalog/registry";

/**
 * 관리자 에셋의 종류. 사용자 업로드와 같은 어휘라 정의는 `assetKind.ts`에 있다.
 * 기존 호출부(50여 곳)를 위해 이름만 남긴다.
 */
export type AdminAssetKind = ThemeAssetKind;
export type AdminAssetPlatform = ThemePlatform | "all";
export type AdminAssetTargetKind = "exact_role" | "asset_kind";

export type AdminAssetRecommendationFamily = "bubble" | "background" | "icon" | "profile";

export type AdminAssetRecommendationPool = {
  readonly key: string;
  readonly platform: ThemePlatform;
  readonly kind: AdminAssetKind;
  readonly role: ThemeResourceRole;
  readonly family?: AdminAssetRecommendationFamily;
};

/** 호환 family는 안정된 key/대표 role을 공유하고 규격이 다른 슬롯은 role 전용 풀로 남긴다. */
export function getAdminAssetRecommendationPool(
  slot: { readonly role: ThemeResourceRole; readonly kind: AdminAssetKind },
  platform: ThemePlatform,
): AdminAssetRecommendationPool {
  // Picker isolation must not change the legacy export compatibility family.
  const family = slot.role === "tab_background_image" || slot.role === "theme_icon"
    ? undefined : getAdminAssetRecommendationFamily(slot.kind, slot.role);
  return {
    key: [platform, slot.kind, family ? `family:${family}` : `role:${slot.role}`].join("|"),
    platform,
    kind: slot.kind,
    role: family ? getRecommendationPoolRepresentativeRole(family) : slot.role,
    ...(family ? { family } : {}),
  };
}

export function getAdminAssetRecommendationFamily(
  assetKind: AdminAssetKind,
  role: string,
): AdminAssetRecommendationFamily | undefined {
  if (assetKind === "bubble" && role.startsWith("bubble_")) return "bubble";
  if (assetKind === "background" && isSharedBackgroundRole(role)) return "background";
  // kind 전체 target 도입 전의 theme/tab icon을 암호 표시에서도 재사용하되, 규격이 다른
  // splash와 친구 추가 이미지는 같은 family로 묶지 않는다.
  if (assetKind === "icon" && isSharedIconRole(role)) return "icon";
  /**
   * 프로필은 권장 크기가 갈리지만(기본 220×220, 전체 보기 320×320) 같은 family로 묶는다.
   *
   * `splash`·친구 추가 이미지를 icon family에서 뺀 것과 다른 판단인 이유는, 프로필 슬롯이
   * 이미 서로의 그림을 쓰고 있기 때문이다. `profile_image_full_*`은 기본 에셋이 없어 항상
   * `profile_image_*`의 선택을 상속하고(`getImageAssetFallbackRole`), 프로필에는 Android
   * raster plan이 없어(`android/rasterPlan.ts`) 그 원본이 크기 변환 없이 그대로 두 경로에
   * 들어간다. 즉 family가 새로 만드는 규격 조합은 없고, 반대로 묶지 않으면 상속으로 들어간
   * 그림이 내보내기 ACL에서만 거부된다.
   */
  if (assetKind === "profile" && isSharedProfileRole(role)) return "profile";
  return undefined;
}

function getRecommendationPoolRepresentativeRole(family: AdminAssetRecommendationFamily): ThemeResourceRole {
  if (family === "bubble") return "bubble_me_1";
  if (family === "background") return "main_background";
  if (family === "profile") return "profile_image_1";
  return "tab_icon_friends";
}

function isSharedBackgroundRole(role: string): boolean {
  return role === "main_background" || role === "chat_background" || role === "tab_background_image";
}

function isSharedIconRole(role: string): boolean {
  return role === "theme_icon" || role.startsWith("tab_icon_") || role.startsWith("passcode_indicator_");
}

function isSharedProfileRole(role: string): boolean {
  return role === "profile_image" || role.startsWith("profile_image_");
}

/**
 * 업로드 이미지의 크기.
 *
 * 한때 `shapes`·`aspectRatio`·`transparentPixelRatio`도 함께 담았지만, 추천 판정이
 * target 기반으로 옮겨간 뒤로는 어느 것도 동작을 바꾸지 않고 화면 문구로만 쓰였다. 특히
 * 투명도는 이미지마다 캔버스에 그려 전 픽셀 알파를 훑어야 해서 업로드 경로에서 가장 비쌌다.
 *
 * 크기는 남긴다 — 말풍선 마커 기본값(`createDefaultBubbleAdjustment`)과 해상도·비율 경고가
 * 실제로 쓴다. 기존 행에 남아 있는 다른 키는 읽을 때 무시하므로 migration이 필요 없다.
 */
export type AdminAssetAnalysis = {
  readonly width?: number;
  readonly height?: number;
};

export type AdminBubbleAdjustment = {
  readonly markers?: Markers;
  readonly insets?: Insets;
  readonly stretch?: StretchPoint;
};

export type AdminBubbleSpec = {
  readonly androidMarkers: Markers;
  readonly iosInsets: Insets;
  readonly iosStretch: StretchPoint;
  /**
   * 공통 편집기의 기준 geometry. 플랫폼별 원본 크기가 다를 수 있어 variant별로 보관한다.
   * 기존 markers/insets/stretch는 export와 구버전 레코드 호환을 위해 계속 함께 저장한다.
   */
  readonly geometry?: Partial<Record<ThemePlatform, BubbleGeometry>>;
};

export type AdminAssetTarget = {
  readonly id?: string;
  readonly assetId?: string;
  readonly platform: AdminAssetPlatform;
  readonly slotRole?: ThemeResourceRole;
  readonly targetKind: AdminAssetTargetKind;
  readonly priority: number;
  /** legacy visibility flag; availability is now determined by registration and target compatibility. */
  readonly enabled: boolean;
};

export type AdminAssetPlatformVariant = {
  readonly id?: string;
  readonly assetId?: string;
  /** 현재 variant 바이트와 정확히 일치하는 active catalog object id. */
  readonly assetObjectId?: string;
  readonly platform: ThemePlatform;
  readonly storagePath: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly analysis?: AdminAssetAnalysis;
  readonly previewUrl?: string;
};

/** 추천 API가 registry active revision과 함께 내려주는 browser-side export ref metadata. */
export type AdminAssetCatalogRef = {
  readonly selection: CatalogAssetSelection;
  readonly fileName: string;
  readonly mimeType: string;
  readonly size: number;
  readonly sourceScale: 1 | 2 | 3;
  readonly width: number;
  readonly height: number;
  readonly pngSignatureVerified: boolean;
};

export type AdminAssetBubbleDecoration = {
  readonly layerId: string;
  readonly storagePath: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly previewUrl?: string;
};

export type AdminAssetBubbleDesign = {
  readonly recipe: BubbleFamilyDesignSpec;
  readonly geometryMode: "generated" | "manual";
  readonly decorations: readonly AdminAssetBubbleDecoration[];
};

export type AdminAssetCandidate = {
  readonly id: string;
  readonly slotRole: ThemeResourceRole;
  readonly platform: AdminAssetPlatform;
  readonly assetKind?: AdminAssetKind;
  readonly analysis?: AdminAssetAnalysis;
  readonly bubbleAdjustment?: AdminBubbleAdjustment;
  readonly bubbleSpec?: AdminBubbleSpec;
  readonly targets?: readonly AdminAssetTarget[];
  readonly variants?: readonly AdminAssetPlatformVariant[];
  readonly bubbleDesign?: AdminAssetBubbleDesign;
  readonly title: string;
  readonly note?: string;
  readonly tags: string[];
  readonly fileName: string;
  readonly mimeType: string;
  readonly storagePath: string;
  readonly blob?: Blob;
  readonly file?: File;
  readonly previewUrl?: string;
  /** 현재 canonical 바이트와 정확히 일치하는 active catalog object id. */
  readonly assetObjectId?: string;
  /** active GCS catalog object가 후보 원본과 정확히 일치할 때만 추천 API가 붙인다. */
  readonly catalog?: AdminAssetCatalogRef;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly enabled: boolean;
};

export type AdminAssetTargetInput = Omit<AdminAssetTarget, "id" | "assetId">;

export type AdminAssetCandidateInput = Omit<AdminAssetCandidate, "id" | "createdAt" | "updatedAt" | "enabled" | "storagePath" | "blob" | "previewUrl" | "file" | "targets" | "bubbleSpec"> & {
  readonly id?: string;
  readonly enabled?: boolean;
  readonly blob: Blob;
  readonly targets?: readonly AdminAssetTargetInput[];
  readonly bubbleSpec?: AdminBubbleSpec;
};

export type AdminAssetCandidateUpdate = {
  readonly title: string;
  readonly enabled?: boolean;
  readonly targets?: readonly AdminAssetTargetInput[];
  readonly bubbleSpec?: AdminBubbleSpec;
  readonly bubbleAdjustment?: AdminBubbleAdjustment;
};

export type AdminAssetPage = {
  readonly items: AdminAssetCandidate[];
  readonly nextCursor?: string;
};

export type AdminAssetListOptions = {
  readonly platform?: ThemePlatform;
  readonly assetKind?: AdminAssetKind;
  readonly slotRole?: ThemeResourceRole;
  readonly cursor?: string;
  readonly limit?: number;
};

export type CanonicalAdminAsset = {
  readonly id: string;
  /** 현재 canonical 바이트와 정확히 일치하는 active catalog object id. */
  readonly assetObjectId?: string;
  readonly assetKind?: AdminAssetKind;
  readonly analysis?: AdminAssetAnalysis;
  readonly bubbleSpec?: AdminBubbleSpec;
  readonly title: string;
  readonly note?: string;
  readonly tags: string[];
  readonly fileName: string;
  readonly mimeType: string;
  readonly storagePath: string;
  readonly enabled: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly targets: readonly AdminAssetTarget[];
  readonly variants: readonly AdminAssetPlatformVariant[];
  readonly bubbleDesign?: AdminAssetBubbleDesign;
};

export type AdminAssetRecommendationItem = CanonicalAdminAsset & {
  readonly target: AdminAssetTarget;
  readonly matchRank: 0 | 1;
  readonly previewUrl?: string;
};

export type AdminAssetPersistencePayload = {
  readonly asset: {
    readonly id: string;
    readonly slot_role: ThemeResourceRole;
    readonly platform: AdminAssetPlatform;
    readonly asset_kind: AdminAssetKind | null;
    readonly analysis: AdminAssetAnalysis | null;
    readonly bubble_adjustment: AdminBubbleAdjustment | null;
    readonly title: string;
    readonly note: string | null;
    readonly tags: readonly string[];
    readonly file_name: string;
    readonly mime_type: string;
    readonly storage_path: string;
    /** 새 바이트 저장 뒤 이전 catalog 연결을 먼저 끊는다. publisher 성공 시 새 id를 기록한다. */
    readonly asset_object_id: string | null;
    readonly enabled: boolean;
    readonly created_by?: string | null;
  };
  readonly targets: readonly {
    readonly asset_id: string;
    readonly platform: AdminAssetPlatform;
    readonly slot_role: ThemeResourceRole | null;
    readonly target_kind: AdminAssetTargetKind;
    readonly priority: number;
    readonly enabled: boolean;
  }[];
  readonly bubbleSpec?: {
    readonly asset_id: string;
    readonly android_markers: Markers;
    readonly ios_insets: Insets;
    readonly ios_stretch: StretchPoint;
    readonly geometry: Partial<Record<ThemePlatform, BubbleGeometry>> | null;
  };
};

export class AdminAssetDomainError extends Error {
  constructor(readonly code: "INVALID_ASSET_TITLE" | "INVALID_ASSET_TARGET" | "INVALID_BUBBLE_SPEC" | "INVALID_CANONICAL_ASSET_ROW") {
    super(code);
    this.name = "AdminAssetDomainError";
  }
}

export function assertValidAdminAssetCandidateInput(input: AdminAssetCandidateInput): void {
  const title = input.title.trim();
  if (!title || title.length > 100) throw new AdminAssetDomainError("INVALID_ASSET_TITLE");
  const targets = resolveAdminAssetTargets(input);
  if (targets.length < 1) throw new AdminAssetDomainError("INVALID_ASSET_TARGET");
  for (const target of targets) validateTarget(target);
  if (input.assetKind === "bubble") {
    const spec = input.bubbleSpec ?? bubbleAdjustmentToSpec(input.bubbleAdjustment);
    if (!spec || !isValidBubbleSpec(spec)) throw new AdminAssetDomainError("INVALID_BUBBLE_SPEC");
  }
}

export function createAdminAssetPersistencePayload(input: AdminAssetCandidateInput, id: string, storagePath: string, createdBy?: string | null): AdminAssetPersistencePayload {
  assertValidAdminAssetCandidateInput(input);
  const targets = resolveAdminAssetTargets(input);
  const representative = targets[0];
  if (!representative) throw new AdminAssetDomainError("INVALID_ASSET_TARGET");
  const bubbleSpec = input.assetKind === "bubble" ? input.bubbleSpec ?? bubbleAdjustmentToSpec(input.bubbleAdjustment) : undefined;
  const bubbleAdjustment = bubbleSpec ? bubbleSpecToAdjustment(bubbleSpec) : input.bubbleAdjustment;
  return {
    asset: {
      id,
      slot_role: representative.slotRole ?? input.slotRole,
      platform: representative.platform,
      asset_kind: input.assetKind ?? null,
      analysis: input.analysis ?? null,
      bubble_adjustment: bubbleAdjustment ?? null,
      title: input.title.trim(),
      note: input.note?.trim() || null,
      tags: [...input.tags],
      file_name: input.fileName,
      mime_type: input.mimeType || "application/octet-stream",
      storage_path: storagePath,
      asset_object_id: null,
      enabled: input.enabled ?? true,
      created_by: createdBy ?? null,
    },
    targets: targets.map((target) => ({
      asset_id: id,
      platform: target.platform,
      slot_role: target.slotRole ?? null,
      target_kind: target.targetKind,
      priority: target.priority,
      enabled: target.enabled,
    })),
    bubbleSpec: bubbleSpec
      ? {
          asset_id: id,
          android_markers: bubbleSpec.androidMarkers,
          ios_insets: bubbleSpec.iosInsets,
          ios_stretch: bubbleSpec.iosStretch,
          geometry: bubbleSpec.geometry ?? null,
        }
      : undefined,
  };
}

export function mapCanonicalAdminAssetRow(row: unknown): CanonicalAdminAsset {
  const record = requireRecord(row);
  const id = requireString(record.id);
  const title = requireString(record.title).trim();
  if (!title) throw new AdminAssetDomainError("INVALID_CANONICAL_ASSET_ROW");
  const targets = parseTargets(record.admin_asset_targets, id, record);
  const variants = parseVariants(record.admin_asset_variants, id);
  const assetKind = parseOptionalAssetKind(record.asset_kind);
  const bubbleSpec = parseOptionalBubbleSpec(record.admin_asset_bubble_specs ?? record.bubble_spec);
  const bubbleDesign = parseBubbleDesign(record.admin_asset_bubble_designs);
  if (assetKind === "bubble" && bubbleSpec && !isValidBubbleSpec(bubbleSpec)) throw new AdminAssetDomainError("INVALID_BUBBLE_SPEC");
  return {
    id,
    assetKind,
    analysis: parseOptionalAnalysis(record.analysis),
    bubbleSpec,
    title,
    note: readOptionalString(record.note),
    tags: readStringArray(record.tags),
    fileName: requireString(record.file_name),
    mimeType: requireString(record.mime_type),
    storagePath: requireString(record.storage_path),
    enabled: readBoolean(record.enabled, true),
    createdAt: dateToMs(readOptionalString(record.created_at)),
    updatedAt: dateToMs(readOptionalString(record.updated_at)),
    targets,
    variants,
    assetObjectId: readOptionalString(record.asset_object_id),
    bubbleDesign,
  };
}

export function canonicalAdminAssetToCandidate(
  asset: CanonicalAdminAsset,
  previewUrl?: string,
  variantPreviewUrls: Readonly<Record<string, string>> = {},
): AdminAssetCandidate {
  const representative = selectRepresentativeTarget(asset.targets);
  return {
    id: asset.id,
    slotRole: representative.slotRole ?? legacyRoleFromKind(asset.assetKind),
    platform: representative.platform,
    assetKind: asset.assetKind ?? inferLegacyAssetKind(representative.slotRole ?? legacyRoleFromKind(asset.assetKind)),
    analysis: asset.analysis,
    bubbleAdjustment: asset.bubbleSpec ? bubbleSpecToAdjustment(asset.bubbleSpec) : undefined,
    bubbleSpec: asset.bubbleSpec,
    targets: asset.targets,
    variants: asset.variants.map((variant) => ({ ...variant, previewUrl: variantPreviewUrls[variant.storagePath] })),
    bubbleDesign: asset.bubbleDesign,
    title: asset.title,
    note: asset.note,
    tags: asset.tags,
    fileName: asset.fileName,
    mimeType: asset.mimeType,
    storagePath: asset.storagePath,
    previewUrl,
    assetObjectId: asset.assetObjectId,
    createdAt: asset.createdAt,
    updatedAt: asset.updatedAt,
    enabled: asset.enabled,
  };
}

export function selectAdminAssetPlatformVariant(asset: Pick<AdminAssetCandidate, "variants">, platform: ThemePlatform): AdminAssetPlatformVariant | undefined {
  return asset.variants?.find((variant) => variant.platform === platform);
}

export function bubbleSpecToAdjustment(spec: AdminBubbleSpec): AdminBubbleAdjustment {
  return {
    markers: spec.androidMarkers,
    insets: spec.iosInsets,
    stretch: spec.iosStretch,
  };
}

/**
 * 새 말풍선 후보의 초기 조정값.
 *
 * 원본 크기를 모르면 60x42로 가정한다 — 실패해도 편집기에서 바로 고칠 수 있는 값이어야 하고,
 * 0이나 음수가 나오면 마커·inset이 뒤집혀 미리보기가 깨진다. 그래서 모든 값에 하한을 둔다.
 */
/** 관리자 화면과 편집기 후보 카드가 함께 쓰는 종류 이름. */
export function getAdminAssetKindLabel(kind: AdminAssetKind): string {
  const labels: Record<AdminAssetKind, string> = {
    background: "배경 이미지",
    icon: "아이콘",
    bubble: "말풍선",
    profile: "프로필",
    launcher: "런처 아이콘",
    passcode: "잠금화면 배경",
  };
  return labels[kind];
}

export function createDefaultBubbleAdjustment(analysis?: AdminAssetAnalysis | null): AdminBubbleAdjustment {
  const width = Math.max(8, analysis?.width ?? 60);
  const height = Math.max(8, analysis?.height ?? 42);
  return {
    markers: createDefaultBubbleMarkers(width, height),
    insets: createDefaultBubbleInsets(width, height),
    stretch: createDefaultBubbleStretch(width, height),
  };
}

/** 가운데 약 16%를 늘어나는 구간으로 잡는다. `end`는 항상 `start`보다 크다. */
export function createDefaultBubbleMarkers(width = 60, height = 42): Markers {
  const xStart = Math.max(1, Math.floor(width * 0.42));
  const xEnd = Math.max(xStart + 1, Math.floor(width * 0.58));
  const yStart = Math.max(1, Math.floor(height * 0.42));
  const yEnd = Math.max(yStart + 1, Math.floor(height * 0.58));
  return {
    top: { start: xStart, end: xEnd },
    left: { start: yStart, end: yEnd },
    right: { start: yStart, end: yEnd },
    bottom: { start: xStart, end: xEnd },
  };
}

export function createDefaultBubbleInsets(width = 60, height = 42): Insets {
  return {
    top: Math.max(1, Math.round(height * 0.28)),
    right: Math.max(1, Math.round(width * 0.28)),
    bottom: Math.max(1, Math.round(height * 0.28)),
    left: Math.max(1, Math.round(width * 0.28)),
  };
}

export function createDefaultBubbleStretch(width = 60, height = 42): StretchPoint {
  return {
    x: Math.max(1, Math.round(width * 0.5)),
    y: Math.max(1, Math.round(height * 0.5)),
  };
}

export function bubbleAdjustmentToSpec(
  adjustment?: AdminBubbleAdjustment,
  geometry?: Partial<Record<ThemePlatform, BubbleGeometry>>,
): AdminBubbleSpec | undefined {
  if (!adjustment?.markers || !adjustment.insets || !adjustment.stretch) return undefined;
  return {
    androidMarkers: adjustment.markers,
    iosInsets: adjustment.insets,
    iosStretch: adjustment.stretch,
    ...(geometry && (geometry.android || geometry.ios) ? { geometry } : {}),
  };
}

/**
 * 슬롯 → 종류. 규칙은 `assetKind.ts`가 갖는다.
 *
 * 검사 순서가 규칙의 일부라 복제하면 어긋난다. 관리자 화면과 사용자 업로드 공유가 같은 함수를
 * 써야 같은 이미지가 양쪽에서 같은 종류로 보인다.
 */
export const inferAdminAssetKind = inferThemeAssetKind;
export const inferLegacyAssetKind = inferLegacyThemeAssetKind;

export function isValidBubbleAdjustment(value: AdminBubbleAdjustment): boolean {
  return isValidBubbleSpecLike(value.markers, value.insets, value.stretch);
}

/**
 * 말풍선 빌더로 만든 에셋의 target이 유효한지 판별한다.
 *
 * 편집기에서 말풍선을 비파괴로 좌우반전할 수 있으므로(`bubbleFlipX`), 등록 시점에 슬롯을 하나로
 * 고정할 필요가 없다 — `bubble_me_1`용으로 만든 그림도 `bubble_you_1`에서 반전해 쓸 수 있다. 그래서
 * 두 형태를 모두 허용한다.
 *
 * - 그룹 target: `targetKind: "asset_kind"`(슬롯 없음) 하나만 — Android 4개/iOS 8개 말풍선 역할이 공유하는 후보가 된다.
 * - 슬롯 전용 target: 모든 target이 `slot`에 대한 `exact_role` — 특정 슬롯에만 고정하고 싶을 때를 위해 남겨 둔다.
 */
export function isValidBubbleBuilderTargets(targets: readonly AdminAssetTargetInput[], slotRole: ThemeResourceRole): boolean {
  if (!targets.length) return false;
  const isSharedGroupTarget = targets.length === 1 && targets[0]?.targetKind === "asset_kind" && !targets[0]?.slotRole;
  if (isSharedGroupTarget) return true;
  return targets.every((target) => target.targetKind === "exact_role" && target.slotRole === slotRole);
}

function resolveAdminAssetTargets(input: AdminAssetCandidateInput): readonly AdminAssetTargetInput[] {
  if (input.targets && input.targets.length > 0) return input.targets;
  return [
    {
      platform: input.platform,
      slotRole: input.slotRole,
      targetKind: "exact_role",
      priority: 0,
      enabled: input.enabled ?? true,
    },
  ];
}

function validateTarget(target: AdminAssetTargetInput): void {
  if ((target.targetKind === "exact_role" && !target.slotRole) || (target.targetKind !== "exact_role" && target.slotRole)) {
    throw new AdminAssetDomainError("INVALID_ASSET_TARGET");
  }
}

function parseTargets(value: unknown, assetId: string, fallback: Record<string, unknown>): readonly AdminAssetTarget[] {
  const rows = Array.isArray(value) ? value : [];
  const parsed = rows.map((item) => parseTarget(item, assetId));
  if (parsed.length > 0) return parsed;
  return [
    {
      assetId,
      platform: parsePlatform(fallback.platform),
      slotRole: parseThemeResourceRole(fallback.slot_role),
      targetKind: "exact_role",
      priority: 0,
      enabled: readBoolean(fallback.enabled, true),
    },
  ];
}

function parseVariants(value: unknown, assetId: string): readonly AdminAssetPlatformVariant[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const record = requireRecord(item);
    return {
      id: readOptionalString(record.id),
      assetId: readOptionalString(record.asset_id) ?? assetId,
      assetObjectId: readOptionalString(record.asset_object_id),
      platform: parseThemePlatform(record.platform),
      storagePath: requireString(record.storage_path),
      fileName: requireString(record.file_name),
      mimeType: requireString(record.mime_type),
      analysis: parseOptionalAnalysis(record.analysis),
    };
  });
}

function parseBubbleDesign(value: unknown): AdminAssetBubbleDesign | undefined {
  const source = Array.isArray(value) ? value[0] : value;
  if (source == null) return undefined;
  const record = requireRecord(source);
  const recipe = record.recipe;
  if (!recipe || typeof recipe !== "object" || Array.isArray(recipe)) throw new AdminAssetDomainError("INVALID_CANONICAL_ASSET_ROW");
  const geometryMode = record.geometry_mode;
  if (geometryMode !== "generated" && geometryMode !== "manual") throw new AdminAssetDomainError("INVALID_CANONICAL_ASSET_ROW");
  const decorationRows = record.admin_asset_bubble_decorations;
  const decorations = Array.isArray(decorationRows)
    ? decorationRows.map((item) => {
        const decoration = requireRecord(item);
        return {
          layerId: requireString(decoration.layer_id),
          storagePath: requireString(decoration.storage_path),
          fileName: requireString(decoration.file_name),
          mimeType: requireString(decoration.mime_type),
        };
      })
    : [];
  return { recipe: recipe as BubbleFamilyDesignSpec, geometryMode, decorations };
}

function parseTarget(value: unknown, assetId: string): AdminAssetTarget {
  const record = requireRecord(value);
  const target: AdminAssetTarget = {
    id: readOptionalString(record.id),
    assetId: readOptionalString(record.asset_id) ?? assetId,
    platform: parsePlatform(record.platform),
    slotRole: readOptionalThemeResourceRole(record.slot_role),
    targetKind: parseTargetKind(record.target_kind),
    priority: readInteger(record.priority, 0),
    enabled: readBoolean(record.enabled, true),
  };
  validateTarget(target);
  return target;
}

function parseOptionalBubbleSpec(value: unknown): AdminBubbleSpec | undefined {
  const source = Array.isArray(value) ? value[0] : value;
  if (source == null) return undefined;
  const record = requireRecord(source);
  const spec = {
    androidMarkers: parseMarkers(record.android_markers),
    iosInsets: parseInsets(record.ios_insets),
    iosStretch: parseStretchPoint(record.ios_stretch),
    geometry: parseAdminBubbleGeometry(record.geometry),
  };
  if (!isValidBubbleSpec(spec)) throw new AdminAssetDomainError("INVALID_BUBBLE_SPEC");
  return spec;
}

function parseAdminBubbleGeometry(value: unknown): Partial<Record<ThemePlatform, BubbleGeometry>> | undefined {
  const parsed = parseBubbleGeometryMap(value);
  const geometry = {
    android: parsed.android,
    ios: parsed.ios,
  } satisfies Partial<Record<ThemePlatform, BubbleGeometry>>;
  return geometry.android || geometry.ios ? geometry : undefined;
}

function isValidBubbleSpec(value: AdminBubbleSpec): boolean {
  return isValidBubbleSpecLike(value.androidMarkers, value.iosInsets, value.iosStretch);
}

function isValidBubbleSpecLike(markers: Markers | undefined, insets: Insets | undefined, stretch: StretchPoint | undefined): boolean {
  return Boolean(
    markers &&
      isRange(markers.top) &&
      isRange(markers.left) &&
      isRange(markers.right) &&
      isRange(markers.bottom) &&
      insets &&
      Object.values(insets).every(isNonNegativeInteger) &&
      stretch &&
      isNonNegativeInteger(stretch.x) &&
      isNonNegativeInteger(stretch.y),
  );
}

function parseOptionalAnalysis(value: unknown): AdminAssetAnalysis | undefined {
  if (value == null) return undefined;
  const record = requireRecord(value);
  // 옛 행의 shapes/aspectRatio/transparentPixelRatio는 읽지 않고 버린다.
  return {
    width: readOptionalNumber(record.width),
    height: readOptionalNumber(record.height),
  };
}

function parseMarkers(value: unknown): Markers {
  const record = requireRecord(value);
  return {
    top: parseRange(record.top),
    left: parseRange(record.left),
    right: parseRange(record.right),
    bottom: parseRange(record.bottom),
  };
}

function parseRange(value: unknown): { readonly start: number; readonly end: number } {
  const record = requireRecord(value);
  return { start: requireInteger(record.start), end: requireInteger(record.end) };
}

function parseInsets(value: unknown): Insets {
  const record = requireRecord(value);
  return {
    top: requireInteger(record.top),
    right: requireInteger(record.right),
    bottom: requireInteger(record.bottom),
    left: requireInteger(record.left),
  };
}

function parseStretchPoint(value: unknown): StretchPoint {
  const record = requireRecord(value);
  return { x: requireInteger(record.x), y: requireInteger(record.y) };
}

function selectRepresentativeTarget(targets: readonly AdminAssetTarget[]): AdminAssetTarget {
  const exact = targets.find((target) => target.targetKind === "exact_role" && target.slotRole);
  const enabled = targets.find((target) => target.enabled);
  const fallback = targets[0];
  if (exact) return exact;
  if (enabled) return enabled;
  if (fallback) return fallback;
  throw new AdminAssetDomainError("INVALID_ASSET_TARGET");
}

/**
 * kind 하나를 대표하는 고정 role.
 *
 * `admin_assets.slot_role`이 `NOT NULL`이라 값을 계속 써야 하는데, 그 값이 라우팅이나
 * 매칭의 근거는 아니다(근거는 `admin_asset_targets`다). 슬롯 목록의 첫 항목을 쓰면
 * manifest에 슬롯이 추가·재정렬될 때 같은 kind의 저장값이 조용히 바뀌므로, kind마다 고정된
 * 이 값만 쓴다.
 */
export function legacyRoleFromKind(kind?: AdminAssetKind): ThemeResourceRole {
  if (kind === "bubble") return "bubble_me_1";
  // `profile_image`는 어느 manifest에도 없는 role이다. 저장된 `slot_role`이 실존 슬롯이 아니면
  // export 접근 조회(`requireResourceRole`)가 그 행 전체를 거절한다.
  if (kind === "profile") return "profile_image_1";
  if (kind === "launcher") return "launcher_foreground";
  if (kind === "passcode") return "passcode_background";
  if (kind === "background") return "main_background";
  return "theme_icon";
}

function parseOptionalAssetKind(value: unknown): AdminAssetKind | undefined {
  if (value == null) return undefined;
  if (
    value === "background" ||
    value === "icon" ||
    value === "bubble" ||
    value === "profile" ||
    value === "launcher" ||
    value === "passcode"
  ) return value;
  throw new AdminAssetDomainError("INVALID_CANONICAL_ASSET_ROW");
}

function parsePlatform(value: unknown): AdminAssetPlatform {
  if (value === "android" || value === "ios" || value === "all") return value;
  throw new AdminAssetDomainError("INVALID_CANONICAL_ASSET_ROW");
}

function parseThemePlatform(value: unknown): ThemePlatform {
  if (value === "android" || value === "ios") return value;
  throw new AdminAssetDomainError("INVALID_CANONICAL_ASSET_ROW");
}

function parseTargetKind(value: unknown): AdminAssetTargetKind {
  if (value === "exact_role" || value === "asset_kind") return value;
  throw new AdminAssetDomainError("INVALID_ASSET_TARGET");
}

function parseThemeResourceRole(value: unknown): ThemeResourceRole {
  const role = requireString(value);
  if (!role) throw new AdminAssetDomainError("INVALID_CANONICAL_ASSET_ROW");
  return role as ThemeResourceRole;
}

function readOptionalThemeResourceRole(value: unknown): ThemeResourceRole | undefined {
  if (value == null) return undefined;
  return parseThemeResourceRole(value);
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function requireRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AdminAssetDomainError("INVALID_CANONICAL_ASSET_ROW");
  return value as Record<string, unknown>;
}

function requireString(value: unknown): string {
  if (typeof value !== "string") throw new AdminAssetDomainError("INVALID_CANONICAL_ASSET_ROW");
  return value;
}

function readOptionalString(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function readInteger(value: unknown, fallback: number): number {
  return Number.isInteger(value) ? Number(value) : fallback;
}

function requireInteger(value: unknown): number {
  if (!Number.isInteger(value)) throw new AdminAssetDomainError("INVALID_BUBBLE_SPEC");
  return Number(value);
}

function readOptionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function isNonNegativeInteger(value: unknown): boolean {
  return Number.isInteger(value) && Number(value) >= 0;
}

function isRange(value: { readonly start: number; readonly end: number }): boolean {
  return isNonNegativeInteger(value.start) && isNonNegativeInteger(value.end) && value.start < value.end;
}

function dateToMs(value?: string): number {
  return value ? new Date(value).getTime() : Date.now();
}
