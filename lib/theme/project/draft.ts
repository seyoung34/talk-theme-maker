import { sanitizeBodyStyleMap, type BubbleBodyStyleMap } from "@/lib/theme/engineResult/compose/bodyStyle";
import { getInitialSlotCandidateSelections, type SlotCandidateSelections, type SlotColors, type SlotUploads } from "@/lib/theme/project/state";
import type { RemoteSlotUploads, SystemTemplatePricingType, SystemTemplateStatus, SystemTemplateVisibility } from "@/lib/theme/systemTemplates";
import type { BubbleDecorationSources, BubbleDesigns } from "@/lib/theme/bubbleBuilder";
import type { BubbleGeometry, Insets, Markers, StretchPoint } from "@/lib/theme/types";
import type { ThemePlatform } from "@/lib/theme/types";
import { getThemeSlots, getThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";

export type EditorMode = "user" | "admin";

/**
 * 편집기가 들고 있는 테마 초안 전체.
 *
 * 이 값은 내보내기·저장·복구·자동 저장이 모두 읽고 쓰는 공유 계약이다. 컴포넌트 전용 상태가 아니라
 * 지속·내보내기 대상이므로 타입 경계를 `lib/theme/project`에 둔다. 여기에 없는 값은 내보내기가
 * 관찰할 수 없다는 뜻이고, 반대로 여기 있는 값은 어떤 지속 경로에서도 복원할 수 있어야 한다.
 */
export type ThemeDraft = {
  themeMode?: import("@/lib/theme/themeMode").ThemeMode;
  /** AI 결과가 준 배색 재료. 자동 색을 다시 계산할 때마다 쓰므로 함께 저장한다. */
  colorSeeds?: import("@/lib/theme/colorSeeds").ThemeColorSeeds;
  setBy?: import("@/lib/theme/role/projection").RoleDraft["setBy"];
  uploads: SlotUploads;
  remoteUploadRefs: RemoteSlotUploads;
  colors: SlotColors;
  candidateSelections: SlotCandidateSelections;
  bubbleGeometry: Partial<Record<string, BubbleGeometry>>;
  bubbleMarkers: Partial<Record<string, Markers>>;
  bubbleInsets: Partial<Record<string, Insets>>;
  bubbleStretch: Partial<Record<string, StretchPoint>>;
  /**
   * 슬롯별 좌우반전. 파일을 다시 굽지 않고 결과물을 만드는 마지막 경계에서만 적용한다.
   *
   * 런타임에는 항상 존재하고, 저장 스키마에서만 optional로 읽어 `{}`로 승격한다. 필드가 없는
   * 기존 레코드는 반전이 없는 상태이므로 결과가 달라지지 않는다.
   */
  bubbleFlipX: Partial<Record<string, boolean>>;
  bubbleBodyStyle?: BubbleBodyStyleMap;
  bubbleDesigns: BubbleDesigns;
  bubbleDecorationSources: BubbleDecorationSources;
};

export function createEmptyThemeDraft(): ThemeDraft {
  return {
    uploads: {},
    remoteUploadRefs: {},
    colors: {},
    candidateSelections: {},
    bubbleGeometry: {},
    bubbleMarkers: {},
    bubbleInsets: {},
    bubbleStretch: {},
    bubbleFlipX: {},
    bubbleDesigns: {},
    bubbleDecorationSources: {},
  };
}

/** 새 편집 시작 시 자동 색상 슬롯을 실제 자동 후보에 연결한 초안. */
export function createInitialThemeDraft(platform: ThemePlatform, templateId: ThemeTemplateId): ThemeDraft {
  const template = getThemeTemplate(templateId);
  return {
    ...createEmptyThemeDraft(),
    candidateSelections: getInitialSlotCandidateSelections(getThemeSlots(platform), templateId, template),
  };
}

/**
 * 나중에 추가되어 예전 저장 레코드에는 없을 수 있는 필드들.
 *
 * 런타임 `ThemeDraft`에서는 항상 존재해야 하므로, 저장소에서 읽은 값은 반드시
 * `normalizeThemeDraft()`를 거쳐 들여온다.
 */
type OptionalPersistedDraftKey = "bubbleGeometry" | "bubbleFlipX" | "bubbleDesigns" | "bubbleDecorationSources";

export type PersistedThemeDraft =
  Omit<ThemeDraft, OptionalPersistedDraftKey> & Partial<Pick<ThemeDraft, OptionalPersistedDraftKey>>;

/**
 * 저장소에서 읽은 초안을 런타임 계약으로 승격한다.
 *
 * 복원 지점마다 `?? {}`를 흩어 두면 새 필드가 늘 때 한 곳을 빠뜨리기 쉽고, 빠뜨려도 타입은
 * 통과한다(값이 optional이라). 승격을 한 함수에 모아 두면 필드 추가가 이 함수 하나로 끝난다.
 */
export function normalizeThemeDraft(draft: PersistedThemeDraft): ThemeDraft {
  return {
    ...draft,
    bubbleGeometry: draft.bubbleGeometry ?? {},
    bubbleFlipX: draft.bubbleFlipX ?? {},
    bubbleBodyStyle: sanitizeBodyStyleMap(draft.bubbleBodyStyle),
    bubbleDesigns: draft.bubbleDesigns ?? {},
    bubbleDecorationSources: draft.bubbleDecorationSources ?? {},
  };
}

/**
 * 초안과 함께 보관하는 "지금 무엇을 편집 중인가" 정보.
 *
 * 식별자만 저장하면 복원할 때마다 메타데이터를 다시 조회해야 하고 오프라인에서는 복원이 실패한다.
 * 작업을 잃지 않는 것이 목적이므로 화면에 필요한 값까지 함께 보관한다.
 */
/**
 * 관리자가 시스템 템플릿 저장 다이얼로그에서 편집 중인 값.
 *
 * `ThemeDraft`와 달리 내보내기 결과에는 영향을 주지 않지만, 저장하기 전까지 메모리에만 있어
 * 새로고침하면 사라진다. 폼 상태 그대로(가격·크레딧은 문자열) 보관해 입력 중이던 값을 복원한다.
 */
export type EditorSystemTemplateMetadata = {
  title: string;
  description: string;
  tags: string;
  status: SystemTemplateStatus;
  visibility: SystemTemplateVisibility;
  pricingType: SystemTemplatePricingType;
  priceAmount: string;
  creditCost: string;
};

export type EditorActiveUserTemplate = { id: string; name: string; createdAt: number };

/** 시스템 템플릿의 두 플랫폼 variant를 role 하나로 합쳐 열었다는 표시와, 합친 variant의 ID(내보내기 출처 기록용). */
export type SystemTemplateRoleMerge = {
  editorBaseline?: import("@/lib/theme/role/projection").RoleDraft;
  variantIds: Partial<Record<ThemePlatform, string>>;
  /**
   * 합칠 때 활성 값만 남고 반대 variant의 값이 정본에 들어가지 못한 항목. 사용자가 모르게 사라지지 않게 기록해 두고, 지금은 화면에 보이지 않는다.
   * 이전에 저장된 레코드에는 없다(optional). JSON 안전한 값만 담는다(File 없음).
   */
  conflicts?: SystemTemplateMergeConflict[];
  /** 정본이 더 큰 정사각 이미지라 반대 플랫폼 크기로는 줄여야 하는 role(줄이는 일은 내보내기·미리보기가 한다). */
  needsResize?: SystemTemplateMergeResize[];
};

export type SystemTemplateMergeConflict = {
  role: string;
  bucket: "selections" | "uploads" | "remoteUploadRefs" | "geometry" | "flipX";
  /** 값이 버려진(정본에 못 들어간) 반대 플랫폼. */
  otherPlatform: ThemePlatform;
  /**
   * differs: 값이 달라 활성 값을 남겼다 / unresolved-size: 이미지가 다르고 크기를 모르거나 정사각이 아니라 활성 이미지를 남겼다 /
   * bubble-size-mismatch: 말풍선 그림 크기가 같다고 확인되지 않아 반대 variant의 geometry·반전·옛 편집값을 채우지 않았다.
   */
  reason: "differs" | "unresolved-size" | "bubble-size-mismatch";
};

export type SystemTemplateMergeResize = {
  role: string;
  canonical: { platform: ThemePlatform; width: number; height: number };
  target: { platform: ThemePlatform; width: number; height: number };
};

/**
 * 시스템 템플릿 작업이 `platform`에서 가리킬 variant ID. 양쪽을 합쳐 열었으면 그 플랫폼의 variant, 아니면 연 variant 그대로다.
 * 내보내기 출처 기록과 새로고침·이어하기 때 시스템 템플릿을 다시 찾는 데 쓴다(전환한 플랫폼과 variant 플랫폼이 어긋나지 않게).
 */
export function getSystemVariantIdForPlatform(activeSystemTemplate: { id: string; roleMerge?: SystemTemplateRoleMerge } | null | undefined, platform: ThemePlatform): string | undefined {
  if (!activeSystemTemplate) return undefined;
  return activeSystemTemplate.roleMerge?.variantIds[platform] ?? activeSystemTemplate.id;
}

export type EditorActiveSystemTemplate = {
  id: string;
  bundleId: string;
  title: string;
  description?: string;
  tags: string[];
  status: SystemTemplateStatus;
  visibility: SystemTemplateVisibility;
  pricingType: SystemTemplatePricingType;
  priceAmount?: number;
  creditCost?: number;
  createdAt: number;
  /**
   * 양쪽 플랫폼 variant를 role 하나로 합쳐 열었다(role 모델 단계 3a). 있으면 시스템 템플릿 상태에서도 플랫폼 전환을 허용한다.
   * 합치지 못했거나(반대 variant 없음·읽기 실패·읽기 플래그 꺼짐) 합치지 않았으면 없다. 자동 저장·복구 초안이 그대로 실어 나른다.
   */
  roleMerge?: SystemTemplateRoleMerge;
};
