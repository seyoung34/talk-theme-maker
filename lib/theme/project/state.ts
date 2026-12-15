import { baseCandidateId } from "@/lib/theme/role/ownedId";
import { normalizeThemeTemplateId, type ThemeAssetSlot, type ThemeSlotCandidate, type ThemeStartPayload, type ThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleGeometry, BubbleSlot, Insets, Markers, StretchPoint, ThemeResourceRole, ThemeSection, ThemeSlotGroup } from "@/lib/theme/types";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { applyDerivedColorTransform, getDerivedColorRule } from "@/lib/theme/project/colorInheritance";
import type { CatalogAssetSelection } from "@/lib/theme/assetCatalog/registry";
import type { ImageEditMetadata } from "@/lib/theme/imageEdit";
import { getUploadAssetKind } from "@/lib/theme/assetKind";

export const disabledImageCandidateId = "__none__";
/** 눌림·선택 색을 기준 색 연동으로 되돌리는 후보. 고르면 `colors[slot.id]`를 지운다. */
export const linkedColorCandidateId = "__linked-color__";
export { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";

export type SlotUploadSource = "user" | "template" | "admin";

/**
 * 바이트를 브라우저로 내려받지 않은 업로드 항목의 출처 (계획 §9.1).
 *
 * catalog(GCS)에 원본이 있고 화면은 R2 파생물로 그린다. 실제 바이트가 필요한 순간
 * (이미지 편집·썸네일 굽기 등)에만 `hydrate`로 받는다.
 *
 * `File`이 없어도 하류가 알아야 하는 값 — 이름·MIME·크기 — 을 함께 들고 다닌다. 이게 없으면
 * 소비처마다 "파일이 없으니 건너뛴다"로 갈라져 슬롯이 조용히 비는 버그가 된다.
 */
export type CatalogUploadRef = {
  readonly selection: CatalogAssetSelection;
  readonly fileName: string;
  readonly mimeType: string;
  readonly size: number;
  /** publish 시 registry에서 확정한 원본 배율·크기·PNG attestation. fast path 판정에 쓴다. */
  readonly sourceScale: 1 | 2 | 3;
  readonly width: number;
  readonly height: number;
  readonly pngSignatureVerified: boolean;
  /** fast path를 탈 수 없는 편집/변환 순간에만 기존 Storage 원본을 지연 수화한다. */
  readonly legacyStoragePath?: string;
  /** R2 파생물 URL. File 없이 화면을 그릴 때 쓴다. */
  readonly previewUrl?: string;
};

/**
 * `file`과 `catalog` 중 **적어도 하나**는 있어야 한다.
 *
 * 타입으로 union을 강제하지 않은 이유는 두 값이 동시에 존재하는 상태가 정상이기 때문이다 —
 * catalog 참조를 가진 항목을 편집기에서 hydrate하면 둘 다 갖는다. 대신 읽을 때는
 * `uploadEntryFileName` 같은 helper를 거쳐 분기를 한곳에 모은다.
 */
export type SlotUploadEntry = {
  id: string;
  /** Geometry belongs to the artwork and the role using it, not the active slot. */
  bubbleGeometryByRole?: Partial<Record<string, BubbleGeometry>>;
  file?: File;
  catalog?: CatalogUploadRef;
  source?: SlotUploadSource;
  imageEdit?: ImageEditMetadata;
};

/** File이 있든 catalog 참조뿐이든 같은 이름을 준다. */
export function uploadEntryFileName(entry: SlotUploadEntry): string | undefined {
  return entry.file?.name ?? entry.catalog?.fileName;
}

/**
 * 이 항목을 화면에 그릴 수 있는가.
 *
 * 타일과 미리보기는 `file`(blob) 아니면 `catalog.previewUrl`(R2/서명 URL)에서 그린다. 둘 다
 * 없으면 참조는 멀쩡해서 **내보내기는 정확히 동작하지만** 화면에는 아무것도 안 나온다.
 *
 * 이 상태는 저장·복원을 거치면 실제로 생긴다. `previewUrl`은 만료되므로 저장하지 않는데
 * (`stripVolatileUploadFields`), 복원된 항목은 id가 있어서 재수화 대상으로 잡히지 않기
 * 때문이다. 그래서 "그릴 수 있는가"를 별도로 묻는 자리가 필요하다.
 */
export function canRenderUploadEntry(entry: SlotUploadEntry): boolean {
  return Boolean(entry.file || entry.catalog?.previewUrl);
}

/**
 * 저장소에 넣기 전에 수명이 짧은 값을 떼어 낸다.
 *
 * `previewUrl`은 추천 API가 준 **10분짜리 Supabase 서명 URL**이다(`createSignedUrls(..., 60*10)`).
 * 이 값을 IndexedDB에 넣으면 다음 세션에서 이미 만료된 주소를 `<img>`에 넘겨 슬롯이 조용히
 * 빈다. 시스템 템플릿 경로는 같은 이유로 서명 URL을 JSON에 저장하지 않는다 — 사용자 템플릿·
 * 자동 저장·복구 draft도 같은 규칙을 따른다.
 *
 * `legacyStoragePath`는 만료되지 않는 경로 문자열이라 그대로 남긴다. 다시 열 때 필요한 순간에
 * 이 경로로 서명을 새로 받는다.
 */
export function stripVolatileUploadFields(uploads: SlotUploads): SlotUploads {
  let changed = false;
  const next: SlotUploads = {};

  for (const [slotId, entries] of Object.entries(uploads)) {
    if (!entries?.length) {
      next[slotId] = entries;
      continue;
    }
    next[slotId] = entries.map((entry) => {
      if (!entry.catalog?.previewUrl) return entry;
      changed = true;
      return { ...entry, catalog: durableCatalogRef(entry.catalog) };
    });
  }

  return changed ? next : uploads;
}

/** 만료되는 필드를 뺀 catalog 참조. 필드를 추가하면 여기에도 실어야 저장에서 살아남는다. */
function durableCatalogRef(catalog: CatalogUploadRef): CatalogUploadRef {
  return {
    selection: catalog.selection,
    fileName: catalog.fileName,
    mimeType: catalog.mimeType,
    size: catalog.size,
    sourceScale: catalog.sourceScale,
    width: catalog.width,
    height: catalog.height,
    pngSignatureVerified: catalog.pngSignatureVerified,
    ...(catalog.legacyStoragePath ? { legacyStoragePath: catalog.legacyStoragePath } : {}),
  };
}

/**
 * 브라우저에서 바이트가 반드시 필요한 경로에서 File을 꺼낸다.
 *
 * catalog 참조만 있는 항목이 여기 도달하면 **던진다.** 조용히 템플릿 기본값으로 떨어지면
 * 사용자가 고른 것과 다른 그림이 결과물에 들어가고, 내보내기가 끝난 뒤에야 발견된다.
 * 실패를 눈에 보이게 만드는 편이 낫다.
 *
 * catalog 참조를 바이트 없이 처리하는 경로는 export manifest 참조(계획 §9.2)다. 변환이 필요한
 * 경우에는 각 플랫폼 export가 `legacyStoragePath`를 통해서만 지연 수화한다.
 */
export class UploadSourceUnavailableError extends Error {
  readonly reason = "preparation_failed" as const;

  constructor(readonly detail: string) {
    // `message`는 화면에 그대로 표시된다. 내부 식별자를 담으면 사용자에게 의미 없는 UUID가
    // 노출되므로, 진단 정보는 `detail`에만 두고 콘솔 로그로 흘린다.
    super("이 이미지의 원본을 불러오지 못했습니다. 이미지를 다시 선택하거나 직접 업로드해 주세요.");
    this.name = "UploadSourceUnavailableError";
  }
}

export function requireUploadFile(entry: SlotUploadEntry, context: string): File {
  if (entry.file) return entry.file;
  throw new UploadSourceUnavailableError(
    `${context}: 업로드 ${entry.id}에 로컬 파일이 없습니다. catalog 참조(${entry.catalog?.selection.assetId ?? "?"})는 이 경로에서 아직 처리할 수 없습니다.`,
  );
}

export type SlotUploads = Record<string, SlotUploadEntry[] | undefined>;
export type SlotColors = Record<string, string | undefined>;
export type SlotCandidateSelections = Record<string, string | undefined>;

export type BubbleEditState = {
  geometry?: BubbleGeometry;
  markers?: Markers;
  insets?: Insets;
  stretch?: StretchPoint;
  /**
   * 이 슬롯에서만 적용하는 좌우반전.
   *
   * 선택한 파일(effective file)에 **추가로** 적용하는 delta다. `SlotUploadEntry.imageEdit.state.flipX`와
   * 다르다 — 그쪽은 파일 바이트에 이미 구워진 upload 단위 metadata이고 하류는 다시 적용하지 않는다.
   * 이 값은 프리뷰·썸네일·내보내기가 결과물을 만드는 마지막 경계에서 한 번만 적용한다.
   * 파일이 아니라 슬롯에 붙기 때문에 같은 업로드를 슬롯마다 다른 방향으로 쓸 수 있다.
   */
  flipX?: boolean;
};

export type ThemeProjectState = {
  version: 1;
  templateId: ThemeTemplateId;
  platform: "android" | "ios";
  selectedSection: ThemeSection;
  selectedGroup?: ThemeSlotGroup;
  selectedSlotId?: string;
  candidateSelections: SlotCandidateSelections;
  colorOverrides: SlotColors;
  bubbleEdits: Partial<Record<BubbleSlot, BubbleEditState>>;
  uploads: SlotUploads;
};

export const themeProjectStorageKey = "kakaotalk-theme-maker:project-state:v1";

export function getSlotUploadEntries(slot: ThemeAssetSlot | undefined, uploads: SlotUploads) {
  if (!slot) return [];
  return uploads[slot.id] ?? [];
}

export function bubbleSlotFromRole(role: ThemeResourceRole): BubbleSlot | null {
  if (role === "bubble_me_1" || role === "bubble_me_2") return "me";
  if (role === "bubble_you_1" || role === "bubble_you_2") return "you";
  return null;
}

export function getBubblePairRole(role: ThemeResourceRole): ThemeResourceRole | undefined {
  if (role === "bubble_me_1") return "bubble_me_2";
  if (role === "bubble_me_2") return "bubble_me_1";
  if (role === "bubble_you_1") return "bubble_you_2";
  if (role === "bubble_you_2") return "bubble_you_1";
  return undefined;
}

export function getImageColorFallbackRole(role: ThemeResourceRole): ThemeResourceRole | undefined {
  if (role === "main_background") return "main_background_color";
  if (role === "chat_background") return "chat_background_color";
  if (role === "passcode_background") return "passcode_background_color";
  if (role === "tab_background_image") return "tab_background";
  return undefined;
}

export function getImageAssetFallbackRole(role: ThemeResourceRole): ThemeResourceRole | undefined {
  if (role === "launcher_background") return "theme_icon";
  if (/^bubble_(me|you)_[12]_selected$/.test(role)) return role.replace(/_selected$/, "") as ThemeResourceRole;
  if (role === "profile_image_full_1") return "profile_image_1";
  if (role === "profile_image_full_2") return "profile_image_2";
  if (role === "profile_image_full_3") return "profile_image_3";
  // 탭 선택(focused) 아이콘은 별도 지정이 없으면 기본 아이콘을 상속한다.
  if (role.startsWith("tab_icon_") && role.endsWith("_focused")) {
    return role.slice(0, -"_focused".length) as ThemeResourceRole;
  }
  return undefined;
}

/**
 * 이 색상 슬롯이 기준 색상을 따라가는 중이면 그 기준 슬롯을 돌려준다.
 *
 * 이미지 쪽 `getInheritedSourceSlot`과 판정 규칙을 맞춘다. 특히 **기본 후보가 선택된 상태는
 * 명시적 선택이 아니다**. 새 프로젝트를 만들면 `getInitialSlotCandidateSelections`가 모든
 * 색상 슬롯에 기본 후보 id를 넣어 두기 때문에, 선택값이 있다는 이유만으로 연동을 끄면
 * 연동이 실사용에서 **한 번도 켜지지 않는다**.
 */
export function getInheritedColorSourceSlot(
  slot: ThemeAssetSlot | undefined,
  colors: SlotColors,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  allSlots: ThemeAssetSlot[],
): ThemeAssetSlot | undefined {
  if (!slot || slot.kind !== "color") return undefined;
  // 색을 직접 지정했으면 연동이 아니다. 자동 맞춤도 결과를 `colors[slot.id]`에 쓰므로 함께 걸러진다.
  if (colors[slot.id]) return undefined;

  const selectedId = selections[slot.id];
  const defaultCandidate = getDefaultSelectedCandidate(slot, templateId, template);
  if (selectedId && selectedId !== defaultCandidate?.id) return undefined;

  const rule = getDerivedColorRule(slot.role);
  if (!rule) return undefined;
  return allSlots.find((candidate) => candidate.role === rule.baseRole && candidate.platform === slot.platform);
}

/**
 * 색상 슬롯이 지금 배경/기준 슬롯에 연동돼 있는지 하나로 합쳐 판정한다.
 *
 * 연동 경로가 둘이라(배경 팔레트를 받는 `autoColorRecipe`, 다른 슬롯을 따라가는 파생 규칙)
 * 목록·배지처럼 "연동 여부"만 필요한 자리에서 매번 두 판정을 따로 조합하지 않게 한다.
 */
export function isSlotColorLinked(
  slot: ThemeAssetSlot,
  colors: SlotColors,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  allSlots: ThemeAssetSlot[],
): boolean {
  if (slot.kind !== "color") return false;
  if (slot.autoColorRecipe && selections[slot.id] === autoMainPaletteCandidateId) return true;
  return Boolean(getInheritedColorSourceSlot(slot, colors, selections, templateId, template, allSlots));
}

export function canDisableImageSlot(slot: ThemeAssetSlot | undefined) {
  return Boolean(slot && slot.kind !== "color" && (getImageColorFallbackRole(slot.role) || slot.section === "passcode"));
}

export function isImageSlotDisabled(slot: ThemeAssetSlot | undefined, selections: SlotCandidateSelections) {
  return Boolean(slot && canDisableImageSlot(slot) && selections[slot.id] === disabledImageCandidateId);
}

export function getDefaultColor(slot: ThemeAssetSlot, templateId: ThemeTemplateId, template: ThemeTemplate) {
  if (slot.defaultColor?.[templateId]) return slot.defaultColor[templateId];

  switch (slot.role) {
    case "chat_background_color":
      return template.defaults.chatBackground;
    case "chat_bubble_me_color":
      return template.defaults.mainTitle;
    case "chat_bubble_you_color":
      return template.defaults.mainTitle;
    case "chat_unread_count_color":
      return template.accent;
    case "main_header_color":
      return template.defaults.mainHeader;
    case "main_background_color":
      return template.defaults.mainBackground;
    case "main_header_foreground_color":
      return template.defaults.mainTitle;
    case "main_title_color":
      return template.defaults.mainTitle;
    case "main_title_pressed_color":
      return template.defaults.mainTitle;
    case "main_description_color":
      return template.defaults.mainBody;
    case "main_description_pressed_color":
      return template.defaults.mainBody;
    case "main_body_color":
      return template.defaults.mainBody;
    case "main_paragraph_pressed_color":
      return template.defaults.mainBody;
    case "tab_paragraph_color":
      return template.defaults.mainBody;
    case "tab_paragraph_pressed_color":
      return template.defaults.mainBody;
    case "main_body_cell_color":
      return withAlpha(template.defaults.mainBackground, "00");
    case "main_body_cell_pressed_color":
      return "#99E4E6E9";
    case "main_body_cell_border_color":
      return "#33111111";
    case "main_body_cell_border_alpha":
      return "0.18";
    case "main_selected_background_alpha":
      return "0.05";
    case "main_section_title_color":
      return template.defaults.mainTitle;
    case "main_feature_browse_tab_color":
      return template.defaults.tabBackground;
    case "main_feature_browse_tab_focused_color":
      return template.defaults.mainTitle;
    case "feature_primary_color":
    case "feature_primary_pressed_color":
      return template.accent;
    case "main_body_secondary_cell_color":
      return "#FFFFFF";
    case "tab_background":
      return template.defaults.tabBackground;
    case "tab_text_color":
      return template.defaults.mainBody;
    case "tab_light_banner_badge_background_color":
    case "tab_banner_badge_background_color":
      return template.accent;
    case "chat_input_background_color":
      return template.defaults.chatInputBackground;
    case "chat_button_text_color":
      return template.defaults.mainTitle;
    case "chat_button_foreground_color":
      return template.defaults.mainBody;
    case "chat_button_highlighted_foreground_color":
      return template.defaults.mainTitle;
    case "chat_button_background_color":
      return "#0FFFFFFF";
    case "chat_send_button_color":
      return template.defaults.chatSendButton;
    case "chat_send_highlighted_button_color":
      return template.accent;
    case "chat_input_text_color":
      return template.defaults.mainTitle;
    case "chat_send_icon_color":
      return template.defaults.mainTitle;
    case "chat_send_highlighted_icon_color":
      return template.defaults.mainTitle;
    case "chat_menu_icon_color":
      return template.defaults.mainBody;
    case "chat_menu_button_color":
      return withAlpha(template.defaults.mainBody, "14");
    case "direct_share_text_color":
    case "notification_text_color":
      return template.defaults.mainTitle;
    case "direct_share_button_color":
      return template.accent;
    case "direct_share_background_color":
      return lighten(template.defaults.mainBackground, 0.04);
    case "notification_background_color":
      return template.defaults.friendBubble;
    case "notification_background_pressed_color":
      return lighten(template.defaults.friendBubble, -0.04);
    // 잠금화면은 템플릿 defaults에 대응하는 항목이 없어 여기서 직접 든다.
    // 매니페스트의 `defaultColor.basic`과 같은 무채색 계열을 유지한다.
    case "passcode_background_color":
      return "#ECEDEF";
    case "passcode_color":
      return "#111111";
    case "passcode_keypad_color":
      return "#111111";
    case "passcode_keypad_pressed_color":
      return "#8A8F96";
    case "passcode_keypad_background_color":
      return "#FFFFFF";
    case "passcode_keypad_pressed_background_color":
      return "#99E4E6E9";
    case "passcode_pattern_line_color":
      return "#5C6066";
    default:
      return "#ffffff";
  }
}

export function getSlotCandidates(slot: ThemeAssetSlot | undefined, templateId: ThemeTemplateId, template: ThemeTemplate): ThemeSlotCandidate[] {
  if (!slot) return [];

  const configured = slot.candidates?.[templateId];
  if (configured?.length) return configured;

  if (slot.kind === "color") {
    return [
      {
        id: baseCandidateId(slot),
        label: "기본값",
        note: slot.note,
        sourceType: "template-color",
        colorValue: getDefaultColor(slot, templateId, template),
        isDefault: true,
      },
    ];
  }

  const assetUrl = slot.defaultAssetUrls?.[templateId];
  const previewUrl = slot.defaultPreviewAssetUrls?.[templateId] ?? assetUrl;
  const disabledCandidate = {
    id: disabledImageCandidateId,
    label: "이미지 사용 안 함",
    note: slot.role === "main_background"
      ? "배경색으로 시작합니다. 이미지를 추가하면 화면 색상을 이미지에 맞춰 자동 조정합니다."
      : getImageColorFallbackRole(slot.role) ? "대응 색상 슬롯 값을 사용합니다." : "해당 이미지를 내보내지 않습니다.",
    sourceType: "template-asset" as const,
  };
  if (!assetUrl) {
    return canDisableImageSlot(slot) ? [disabledCandidate] : [];
  }

  return [
    ...(canDisableImageSlot(slot) ? [disabledCandidate] : []),
    {
      id: baseCandidateId(slot),
      label: "기본값",
      note: slot.note,
      sourceType: "template-asset",
      assetUrl,
      previewUrl,
      isDefault: slot.section !== "passcode",
    },
  ];
}

export function getInitialSlotCandidateSelections(slots: ThemeAssetSlot[], templateId: ThemeTemplateId, template: ThemeTemplate): SlotCandidateSelections {
  return Object.fromEntries(
    slots.map((slot) => {
      const defaultCandidate = getDefaultSelectedCandidate(slot, templateId, template);
      return [slot.id, slot.role.startsWith("tab_icon_") && slot.role.endsWith("_focused") ? undefined : slot.autoColorRecipe ? autoMainPaletteCandidateId : defaultCandidate?.id];
    }),
  );
}

export function getDefaultSelectedCandidate(slot: ThemeAssetSlot | undefined, templateId: ThemeTemplateId, template: ThemeTemplate) {
  const candidates = getSlotCandidates(slot, templateId, template);
  return candidates.find((candidate) => candidate.isDefault) ?? candidates[0];
}

export function getSelectedCandidate(
  slot: ThemeAssetSlot | undefined,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
) {
  if (!slot) return undefined;
  const candidates = getSlotCandidates(slot, templateId, template);
  const selectedId = selections[slot.id];
  return candidates.find((candidate) => candidate.id === selectedId) ?? getDefaultSelectedCandidate(slot, templateId, template);
}

/**
 * 업로드를 공유하는 말풍선 role과 그 **고정 순서**.
 *
 * 순서는 계약이다. 같은 upload ID가 여러 bucket에 있을 때 어느 것을 owner로 볼지, 후보 목록에
 * 어떤 차례로 나타날지가 이 배열로 결정된다.
 *
 * iOS의 `bubble_*_selected` 4개는 이번 범위 밖이다(계획 문서 2-D). 슬롯을 찾을 때
 * `group === "bubbles"` 같은 조건으로 넓히지 말고 이 상수만 쓴다 — 조건으로 넓히면 선택 변형이
 * 의도치 않게 딸려 들어와 플랫폼마다 peer 수가 달라진다.
 */
export const sharedBubbleUploadRoles: readonly ThemeResourceRole[] = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"];

export type UserUploadShareGroup = "background" | "tab-icon" | "bubble";

const sharedBackgroundUploadRoles: readonly ThemeResourceRole[] = ["main_background", "chat_background", "passcode_background"];

/**
 * 관리자와 사용자 업로드는 같은 asset kind 어휘를 쓰되, 공유 가능성까지 kind 하나로 판단하지 않는다.
 * 관리용 kind에는 스플래시·일반 배경·탭 바 9-patch처럼 크기와 출력 방식이 다른 슬롯도 함께
 * 들어간다. 사용자가 자주 재사용하는 전체 화면 배경·탭 아이콘·기본 말풍선만 좁은 공유 그룹으로
 * 열어 잘못된 내보내기를 막는다.
 */
export function getUserUploadShareGroup(slot: ThemeAssetSlot | undefined): UserUploadShareGroup | undefined {
  if (!slot || !getUploadAssetKind(slot)) return undefined;
  if (sharedBackgroundUploadRoles.includes(slot.role)) return "background";
  if (slot.role.startsWith("tab_icon_")) return "tab-icon";
  if (sharedBubbleUploadRoles.includes(slot.role)) return "bubble";
  return undefined;
}

/**
 * 업로드를 공유하는 같은 플랫폼의 다른 슬롯.
 *
 * 관리자/사용자 분류는 같은 kind를 쓰지만, 실제 공유는 호환성이 확인된 세 그룹으로 제한한다.
 * 그룹이 없는 슬롯과 색상 슬롯은 항상 비어 있다.
 *
 * 순서는 계약이다. 같은 upload ID가 여러 bucket에 있을 때 어느 것을 owner로 볼지, 후보 목록에
 * 어떤 차례로 나타날지가 이 순서로 결정된다. 말풍선과 배경은 아래 배열 순서를, 탭 아이콘은
 * manifest 순서를 따른다. 둘 다 결정적이다.
 */
export function getSharedUploadPeers(slot: ThemeAssetSlot | undefined, allSlots: ThemeAssetSlot[]): ThemeAssetSlot[] {
  if (!slot) return [];
  const group = getUserUploadShareGroup(slot);
  if (!group) return [];

  const orderedRoles = group === "bubble"
    ? sharedBubbleUploadRoles
    : group === "background"
      ? sharedBackgroundUploadRoles
      : undefined;
  if (orderedRoles) {
    return orderedRoles
      .map((role) => allSlots.find((candidate) => candidate.role === role && candidate.platform === slot.platform))
      .filter((peer): peer is ThemeAssetSlot => Boolean(peer) && peer!.id !== slot.id);
  }

  return allSlots.filter((candidate) => (
    candidate.id !== slot.id
    && candidate.platform === slot.platform
    && getUserUploadShareGroup(candidate) === group
  ));
}

/**
 * 업로드 하나와 그 업로드가 실제로 들어 있는 bucket.
 *
 * 저장 구조(`SlotUploads`)는 슬롯별 bucket을 그대로 유지하고 **읽을 때만** 공유한다. 그래서
 * 삭제·라벨·미리보기 URL 해석은 "지금 보고 있는 슬롯"이 아니라 owner를 알아야 한다.
 */
export type ResolvedSlotUpload = { ownerSlotId: string; entry: SlotUploadEntry };

export type ResolvedSharedSlotEntry<T> = { ownerSlotId: string; entry: T };

/**
 * 슬롯의 선택 ID를 자기 bucket과 공유 말풍선 peer bucket에서 찾는다.
 *
 * 로컬 `SlotUploads`뿐 아니라 파일이 hydrate되기 전의 원격 ref도 같은 owner 규칙으로
 * 해석해야 하므로 entry의 최소 계약인 `id`만 요구한다. 자기 bucket을 항상 먼저 보고,
 * peer는 `getSharedUploadPeers`의 고정 순서를 따른다.
 */
export function getSelectedSharedSlotEntry<T extends { id: string }>(
  slot: ThemeAssetSlot | undefined,
  entriesBySlot: Record<string, T[] | undefined>,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
  canUsePeerEntry: (entry: T) => boolean = () => true,
): ResolvedSharedSlotEntry<T> | undefined {
  if (!slot || isImageSlotDisabled(slot, selections)) return undefined;
  const selectedId = selections[slot.id];
  if (!selectedId) return undefined;

  const ownerSlots = [slot, ...getSharedUploadPeers(slot, allSlots)];
  for (const ownerSlot of ownerSlots) {
    const entry = (entriesBySlot[ownerSlot.id] ?? []).find((candidate) => (
      candidate.id === selectedId && (ownerSlot.id === slot.id || canUsePeerEntry(candidate))
    ));
    if (entry) return { ownerSlotId: ownerSlot.id, entry };
  }
  return undefined;
}

/**
 * 슬롯이 고를 수 있는 업로드 전체. 말풍선이면 같은 플랫폼 peer의 업로드까지 포함한다.
 *
 * - 자기 bucket이 항상 먼저다.
 * - peer에서는 `source: "admin"` entry를 제외한다. admin ID는 여러 bucket에 중복될 수 있어
 *   owner가 모호하고 슬롯별 조정값도 다를 수 있다.
 * - 같은 ID가 여러 bucket에 있으면 자기 bucket 우선, 그다음 고정 순서의 첫 entry를 쓴다.
 */
export function getSharedSlotUploadEntries(
  slot: ThemeAssetSlot | undefined,
  uploads: SlotUploads,
  allSlots: ThemeAssetSlot[],
): ResolvedSlotUpload[] {
  if (!slot) return [];
  const own = (uploads[slot.id] ?? []).map((entry) => ({ ownerSlotId: slot.id, entry }));
  const peers = getSharedUploadPeers(slot, allSlots);
  if (peers.length === 0) return own;

  const seen = new Set(own.map((resolved) => resolved.entry.id));
  const shared: ResolvedSlotUpload[] = [];
  for (const peer of peers) {
    for (const entry of uploads[peer.id] ?? []) {
      if ((entry.source ?? "user") === "admin") continue;
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      shared.push({ ownerSlotId: peer.id, entry });
    }
  }
  return [...own, ...shared];
}

/** 선택된 업로드와 그 owner bucket. 공유 풀을 읽는 canonical 경계다. */
export function getSelectedUploadRef(
  slot: ThemeAssetSlot | undefined,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
): ResolvedSlotUpload | undefined {
  return getSelectedSharedSlotEntry(
    slot,
    uploads,
    selections,
    allSlots,
    (entry) => (entry.source ?? "user") !== "admin",
  );
}

/**
 * 공유 풀의 업로드 하나를 다른 슬롯의 선택으로 넘길 때 필요한 작업.
 *
 * - `reference`: target이 선택 ID만 기록하면 owner bucket에서 그대로 읽힌다. 사본을 만들면
 *   원본과 별개 항목이 되어 저장·내보내기에서 두 번 취급되고, 한쪽만 지워도 다른 쪽이 남는다.
 * - `duplicate`: target이 owner bucket을 읽을 수 없으므로 target bucket에 entry가 있어야 한다.
 *   `source: "admin"` entry가 여기 해당한다 — `getSelectedUploadRef`가 peer bucket의 admin entry를
 *   제외하기 때문이다. ID만 기록하면 선택이 해석되지 않아 미리보기와 내보내기가 조용히 기본
 *   이미지로 되돌아간다.
 *
 * 판정은 canonical reader에게 그대로 물어서 얻는다. 공유 필터 규칙을 여기에 다시 쓰면 한쪽만
 * 바뀌었을 때 계획과 해석이 어긋난다.
 */
export type SharedUploadCopyPlan =
  | { kind: "reference"; uploadId: string }
  | { kind: "duplicate"; uploadId: string; entry: SlotUploadEntry };

export function planSharedUploadCopy(
  sourceSlot: ThemeAssetSlot | undefined,
  targetSlot: ThemeAssetSlot | undefined,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
): SharedUploadCopyPlan | undefined {
  if (!targetSlot) return undefined;
  const selected = getSelectedUploadRef(sourceSlot, uploads, selections, allSlots);
  if (!selected) return undefined;

  const uploadId = selected.entry.id;
  const resolvedForTarget = getSelectedUploadRef(
    targetSlot,
    uploads,
    { ...selections, [targetSlot.id]: uploadId },
    allSlots,
  );
  return resolvedForTarget
    ? { kind: "reference", uploadId }
    : { kind: "duplicate", uploadId, entry: selected.entry };
}

/** 공유 풀 안에서 이 업로드를 현재 선택으로 쓰고 있는 슬롯들. */
export function findUploadReferenceSlots(
  uploadId: string,
  ownerSlotId: string,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
): ThemeAssetSlot[] {
  const owner = allSlots.find((slot) => slot.id === ownerSlotId);
  if (!owner) return [];
  return [owner, ...getSharedUploadPeers(owner, allSlots)].filter((slot) => selections[slot.id] === uploadId);
}

export type UploadRemovalPlan =
  | { kind: "blocked"; blockingSlots: ThemeAssetSlot[] }
  | { kind: "remove"; ownerSlotId: string };

/**
 * 공유 업로드 삭제 판정.
 *
 * 업로드는 owner bucket에 하나만 있으므로, 지우면 그것을 고른 **모든** 슬롯이 선택을 잃는다.
 * 요청한 슬롯 말고 다른 슬롯이 쓰고 있으면 지우지 않고 어디서 쓰는지 알려 준다. 암묵적 연쇄
 * 삭제나 기본값 복원은 사용자가 손대지 않은 슬롯의 선택을 조용히 되돌리는 일이 된다.
 */
export function planUploadRemoval(
  uploadId: string,
  ownerSlotId: string,
  requestingSlotId: string,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
): UploadRemovalPlan {
  const blockingSlots = findUploadReferenceSlots(uploadId, ownerSlotId, selections, allSlots)
    .filter((slot) => slot.id !== requestingSlotId);
  if (blockingSlots.length > 0) return { kind: "blocked", blockingSlots };
  return { kind: "remove", ownerSlotId };
}

/**
 * `allSlots`는 필수다. 빈 배열을 넘기면 공유가 꺼져 peer bucket의 선택을 못 찾고, 호출부는
 * "업로드가 없다"고 판단해 조용히 기본 이미지로 되돌아간다. 타입으로 강제해 그 실수를 막는다.
 */
export function getSelectedUpload(
  slot: ThemeAssetSlot | undefined,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
) {
  return getSelectedUploadRef(slot, uploads, selections, allSlots)?.entry;
}

// 파생 슬롯(예: 탭 선택 아이콘)이 직접 선택 없이 기본 슬롯을 상속 중이면 그 기본 슬롯을 돌려준다.
// - 별도 업로드를 골랐거나 기본 candidate 외의 것을 직접 선택했으면 상속하지 않는다(독립).
export function getInheritedSourceSlot(
  slot: ThemeAssetSlot | undefined,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  allSlots: ThemeAssetSlot[],
): ThemeAssetSlot | undefined {
  if (!slot) return undefined;
  const fallbackRole = getImageAssetFallbackRole(slot.role);
  if (!fallbackRole) return undefined;
  if (slot.role === "launcher_background") {
    const icon = allSlots.find(candidate => candidate.role === "theme_icon" && candidate.platform === slot.platform);
    if (!icon || !getSelectedUpload(icon, uploads, selections, allSlots)) return undefined;
  }
  if (getSelectedUpload(slot, uploads, selections, allSlots)) return undefined;
  const selectedId = selections[slot.id];
  const defaultCandidate = getDefaultSelectedCandidate(slot, templateId, template);
  if (selectedId && defaultCandidate && selectedId !== defaultCandidate.id) return undefined;
  if (slot.role.startsWith("tab_icon_") && slot.role.endsWith("_focused")) {
    const source = allSlots.find((candidate) => candidate.role === fallbackRole && candidate.platform === slot.platform);
    if (!source) return undefined;
    const sourceDefault = getDefaultSelectedCandidate(source, templateId, template);
    if (!getSelectedUpload(source, uploads, selections, allSlots) && (!selections[source.id] || selections[source.id] === sourceDefault?.id)) return undefined;
  }
  return allSlots.find((candidate) => candidate.role === fallbackRole && candidate.platform === slot.platform);
}

/**
 * `allSlots`가 필수인 이유는 `getSelectedUpload`와 같다. 공유 풀을 못 보면 "업로드 선택 없음"으로
 * 판단해 기본 candidate URL을 돌려주고, 사용자가 고른 그림이 조용히 기본 이미지로 바뀐다.
 */
export function getResolvedAssetUrl(
  slot: ThemeAssetSlot | undefined,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  allSlots: ThemeAssetSlot[],
) {
  if (!slot || slot.kind === "color") return undefined;
  if (isImageSlotDisabled(slot, selections)) return undefined;
  if (getSelectedUpload(slot, uploads, selections, allSlots)) return undefined;
  return getSelectedCandidate(slot, selections, templateId, template)?.assetUrl;
}

/**
 * `allSlots`가 필수인 이유는 `getSelectedUpload`와 같다. 빈 배열을 넘기면 연동이 꺼져
 * 파생 색상이 자기 `defaultColor`로 되돌아가고, 편집기와 내보내기가 서로 다른 색을 쓴다.
 */
export function getResolvedColor(
  slot: ThemeAssetSlot | undefined,
  colors: SlotColors,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  allSlots: ThemeAssetSlot[],
): string | undefined {
  if (!slot || slot.kind !== "color") return undefined;
  if (colors[slot.id]) return colors[slot.id];

  // 눌림·선택 색은 직접 지정하지 않았으면 기준 색을 따라간다.
  //
  // 후보 조회보다 **먼저** 판정해야 한다. 색상 슬롯의 `getSelectedCandidate`는 고른 후보가
  // 없어도 기본 후보를 합성해 돌려주므로, 뒤에 두면 그 기본값이 먼저 잡혀 연동이 죽는다.
  //
  // 기준 슬롯이 그 자체로 또 파생일 수 있어(잠금화면 키패드 눌림 → 키패드 숫자 → 잠금화면
  // 텍스트 → 잠금화면 배경) 재귀는 한 단계로 끝나지 않는다. 규칙 그래프에 순환이 없어야만
  // 끝나므로, 그 조건은 `colorInheritance.test.ts`가 규칙 표 전체를 훑어 잠가 둔다.
  const inheritedSource = getInheritedColorSourceSlot(slot, colors, selections, templateId, template, allSlots);
  if (inheritedSource) {
    const baseColor = getResolvedColor(inheritedSource, colors, selections, templateId, template, allSlots);
    const rule = getDerivedColorRule(slot.role);
    // 자기 기본값을 함께 넘긴다. 대비 보정형(읽지 않음 숫자)은 기준 색을 배경으로 삼고
    // 자기 색을 그 위에서 읽히게 미는 방식이라 seed가 자기 쪽이다.
    if (baseColor && rule) return applyDerivedColorTransform(baseColor, rule.transform, getDefaultColor(slot, templateId, template));
  }

  return getSelectedCandidate(slot, selections, templateId, template)?.colorValue ?? getDefaultColor(slot, templateId, template);
}

export function isSlotReady(slot: ThemeAssetSlot, uploads: SlotUploads, colors: SlotColors, selections: SlotCandidateSelections, templateId: ThemeTemplateId, template: ThemeTemplate, allSlots: ThemeAssetSlot[]) {
  if (slot.kind === "color") return Boolean(getResolvedColor(slot, colors, selections, templateId, template, allSlots));
  if (isImageSlotDisabled(slot, selections) && canDisableImageSlot(slot)) return true;
  return Boolean(getSelectedUpload(slot, uploads, selections, allSlots) || getResolvedAssetUrl(slot, uploads, selections, templateId, template, allSlots));
}

export function getCompletion(
  slots: ThemeAssetSlot[],
  uploads: SlotUploads,
  colors: SlotColors,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  authoringSlots: ThemeAssetSlot[] = slots,
) {
  return {
    total: authoringSlots.length,
    ready: authoringSlots.filter((slot) => isSlotReady(slot, uploads, colors, selections, templateId, template, slots)).length,
  };
}

export function slotStatusLabel(slot: ThemeAssetSlot, uploads: SlotUploads, colors: SlotColors, selections: SlotCandidateSelections, templateId: ThemeTemplateId, template: ThemeTemplate, allSlots: ThemeAssetSlot[]) {
  if (slot.kind === "color") {
    if (selections[slot.id] === autoMainPaletteCandidateId) {
      const color = colors[slot.id] ?? getDefaultColor(slot, templateId, template);
      return color ? `자동 · ${color.toUpperCase()}` : "자동 맞춤 대기 중";
    }
    const color = getResolvedColor(slot, colors, selections, templateId, template, allSlots);
    if (!color) return "값 필요";
    // 눌림·선택 색이 기준 색을 따라가는 중이면 그 사실을 값과 함께 보여 준다. 값만 보이면
    // 직접 지정한 것과 구분되지 않아, 기준 색을 바꿨을 때 왜 같이 바뀌는지 알 수 없다.
    return getInheritedColorSourceSlot(slot, colors, selections, templateId, template, allSlots) ? `연동 · ${color.toUpperCase()}` : color.toUpperCase();
  }
  if (isImageSlotDisabled(slot, selections)) return getImageColorFallbackRole(slot.role) ? "색상 사용 중" : "이미지 사용 안 함";
  // 파생 슬롯(탭 선택 아이콘 등)이 연동 중이면 기본 슬롯의 선택 상태를 그대로 표시한다.
  const inheritedSlot = getInheritedSourceSlot(slot, uploads, selections, templateId, template, allSlots);
  if (inheritedSlot && /^bubble_(me|you)_[12]_selected$/.test(slot.role)) return "기본 말풍선과 동일(연동)";
  const sourceSlot = inheritedSlot ?? slot;
  const selectedUpload = getSelectedUpload(sourceSlot, uploads, selections, allSlots);
  if (selectedUpload) return uploadEntryFileName(selectedUpload) ?? "업로드 이미지";
  const selected = getSelectedCandidate(sourceSlot, selections, templateId, template);
  if (selected?.label) return selected.label;
  if (slot.required) return "필수 파일 필요";
  return "선택 파일";
}

function withAlpha(color: string, alpha: string) {
  const value = color.replace("#", "");
  const rgb = value.length === 8 ? value.slice(2) : value.length === 3 ? value.split("").map((character) => `${character}${character}`).join("") : value;
  return `#${alpha}${rgb.slice(-6)}`;
}

function lighten(color: string, amount: number) {
  const value = color.replace("#", "");
  const rgb = value.length === 8 ? value.slice(2) : value;
  const channels = [0, 2, 4].map((index) => Number.parseInt(rgb.slice(index, index + 2), 16));
  const adjusted = channels.map((channel) => Math.max(0, Math.min(255, Math.round(channel + (amount >= 0 ? 255 - channel : channel) * Math.abs(amount)))));
  return `#${adjusted.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

export function createInitialThemeProjectState(
  templateId: ThemeTemplateId,
  platform: "android" | "ios",
  slots: ThemeAssetSlot[],
  template: ThemeTemplate,
): ThemeProjectState {
  return {
    version: 1,
    templateId,
    platform,
    selectedSection: "chatroom",
    selectedGroup: "bubbles",
    selectedSlotId: undefined,
    candidateSelections: getInitialSlotCandidateSelections(slots, templateId, template),
    colorOverrides: {},
    bubbleEdits: {},
    uploads: {},
  };
}

export function readTemplateStartPayload(storageKey: string): ThemeStartPayload | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ThemeStartPayload> & { templateId?: unknown };
    if (typeof parsed.templateId === "string" && (parsed.platform === "android" || parsed.platform === "ios")) {
      return {
        templateId: normalizeThemeTemplateId(parsed.templateId),
        platform: parsed.platform,
        userTemplateId: typeof parsed.userTemplateId === "string" ? parsed.userTemplateId : undefined,
        ...(parsed.useRoleStartPlatform === true ? { useRoleStartPlatform: true } : {}),
        systemTemplateId: typeof parsed.systemTemplateId === "string" ? parsed.systemTemplateId : undefined,
        systemTemplateBundleId: typeof parsed.systemTemplateBundleId === "string" ? parsed.systemTemplateBundleId : undefined,
        sourceSystemTemplateId: typeof parsed.sourceSystemTemplateId === "string" ? parsed.sourceSystemTemplateId : undefined,
        editMode: parsed.editMode === "admin" || parsed.editMode === "user" ? parsed.editMode : undefined,
        autosaveAction: parsed.autosaveAction === "resume" || parsed.autosaveAction === "replace" ? parsed.autosaveAction : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}
