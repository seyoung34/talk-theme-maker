import { resolveEditorColors } from "@/components/project/autoColorRecommendations";
import { withThemeColorAlpha } from "@/lib/theme/color";
import { resolvePlatformPreviewColor } from "@/lib/theme/project/platformColor";
import { inheritAndroidSectionTitle, predatesIosSectionTitle } from "@/lib/theme/project/iosSectionTitle";
import { isDescriptionPickedByUser } from "@/lib/theme/project/legacyOverrides";
import { isRoleDraftReadEnabled } from "@/lib/theme/role/persistence";
import { projectDraftToPlatform } from "@/lib/theme/role/projection";
import type { EditorAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { getResolvedAssetUrl, getResolvedColor, getSelectedCandidate, getSelectedUpload } from "@/lib/theme/project/state";
import { acquireSharedImageUrl, releaseSharedImageUrl } from "@/lib/theme/preview/sharedImageCache";
import { buildTabIconUrls, resolveChatInputColors, resolvePreviewHeaderColor, type TemplatePreviewVisual } from "@/lib/theme/systemTemplates/preview";
import { getThemeSlots, themeTemplates, type ThemeAssetSlot, type ThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";
import type { ThemeColorSeeds } from "@/lib/theme/colorSeeds";
import type { ThemeMode } from "@/lib/theme/themeMode";
import type { UserTemplateRecord } from "@/lib/theme/userTemplates";

/** 내 템플릿·최근 작업·AI 이력을 갤러리 모달이 그리는 값으로 바꾼다. */

/** 저장하지 않는 미리보기용 레코드. 최상위에 `themeMode`·`colorSeeds`가 없는 내 템플릿은 `roleDraft`에서 읽는다. */
export type PreviewRecord = UserTemplateRecord & { themeMode?: ThemeMode; colorSeeds?: ThemeColorSeeds; setBy?: import("@/lib/theme/project/draft").ThemeDraft["setBy"]; /** 저장본이 아니라 방금 조립한 AI 결과다. */ isFreshResult?: boolean; /** 상태 메시지 색을 사용자가 정했는가. 없으면 그렇다. */ keepsPickedDescription?: boolean };

/** 저장된 색 대신 편집기가 보여 줄 색을 담은 사본. 이미지를 복원한 뒤에 부른다(자동 색상이 이미지에서 나온다). */
export async function withEditorColors(record: PreviewRecord): Promise<PreviewRecord> {
  // 섹션 제목 슬롯이 없던 iOS 저장본이라도 정본에 Android 색이 있으면 편집기는 그 색으로 연다(`readRoleDraftFromRecord`).
  const stored = record.platform === "ios" && record.roleDraft && isRoleDraftReadEnabled() && predatesIosSectionTitle(record)
    ? inheritAndroidSectionTitle(record, projectDraftToPlatform(record.roleDraft, "android").draft)
    : record;
  return { ...record, ...await resolveEditorColors({ ...stored, setBy: record.setBy ?? record.roleDraft?.setBy, keepsPickedDescription: record.keepsPickedDescription ?? true, themeMode: record.themeMode ?? record.roleDraft?.themeMode, colorSeeds: record.colorSeeds ?? record.roleDraft?.colorSeeds }) };
}

export function createUserTemplatePreviewUrls(record: UserTemplateRecord) {
  const urls: Record<string, string> = {};
  for (const entries of Object.values(record.uploads)) {
    for (const entry of entries ?? []) {
      // catalog 참조만 있는 항목은 원격 preview URL을 그대로 쓴다. 공유 캐시에 없는 주소라 `releaseSharedImageUrl`이 무시한다.
      if (!entry.file) {
        if (entry.catalog?.previewUrl) urls[entry.id] = entry.catalog.previewUrl;
        continue;
      }
      urls[entry.id] = acquireSharedImageUrl(entry.file);
    }
  }
  return urls;
}

/** `createUserTemplatePreviewUrls`가 획득한 참조를 놓는다. 마지막 소비자가 놓을 때만 실제로 revoke된다. */
export function releasePreviewUrls(urls: Record<string, string> | undefined) {
  Object.values(urls ?? {}).forEach(releaseSharedImageUrl);
}

export function autosaveToUserTemplateRecord(record: EditorAutosaveDraft): PreviewRecord {
  return {
    id: record.id,
    name: "최근 작업",
    templateId: record.source.templateId,
    platform: record.source.platform,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    colors: record.draft.colors,
    uploads: record.draft.uploads,
    candidateSelections: record.draft.candidateSelections,
    bubbleEdits: {
      geometry: record.draft.bubbleGeometry,
      markers: record.draft.bubbleMarkers,
      insets: record.draft.bubbleInsets,
      stretch: record.draft.bubbleStretch,
      flipX: record.draft.bubbleFlipX ?? {},
    },
    bubbleBodyStyle: record.draft.bubbleBodyStyle,
    bubbleDesigns: record.draft.bubbleDesigns,
    bubbleDecorationSources: record.draft.bubbleDecorationSources,
    themeMode: record.draft.themeMode ?? record.roleDraft?.themeMode,
    colorSeeds: record.draft.colorSeeds ?? record.roleDraft?.colorSeeds,
    setBy: record.draft.setBy,
    ...(record.roleDraft ? { roleDraft: record.roleDraft } : {}),
    keepsPickedDescription: isDescriptionPickedByUser({ mode: record.mode, fromSystemTemplate: Boolean(record.source.activeSystemTemplate && !record.source.activeUserTemplate), setBy: record.draft.setBy }),
  };
}

export function createRecordPreviewVisual(record: UserTemplateRecord, urls: Record<string, string> = {}): TemplatePreviewVisual {
  return createUserTemplatePreviewVisual(record, themeTemplates.find((template) => template.id === record.templateId) ?? themeTemplates[0], urls);
}

/** 결과를 받기 전 모달의 자리. 폰 안은 준비 화면이 덮으므로 플랫폼만 의미가 있다. */
export function emptyPreviewRecord(platform: ThemePlatform): UserTemplateRecord {
  return { id: "", name: "", templateId: "basic", platform, createdAt: 0, updatedAt: 0, colors: {}, uploads: {}, candidateSelections: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} } };
}

function createUserTemplatePreviewVisual(record: UserTemplateRecord, template: ThemeTemplate, uploadPreviewUrls: Record<string, string>): TemplatePreviewVisual {
  const slots = getThemeSlots(record.platform);
  const templateId = template.id;
  const bubblePreviewFields = (role: ThemeResourceRole, side: "myBubble" | "friendBubble", suffix: "" | "2") => {
    const slot = findSlotByRole(slots, role);
    const slotId = slot?.id ?? "";
    const { geometry, stretch, insets, markers, flipX } = record.bubbleEdits;
    return {
      [`${side}Image${suffix}`]: resolveUserTemplateImage(slots, role, record, templateId, template, uploadPreviewUrls),
      // File은 blob URL로 그려 이름을 잃으므로 따로 넘긴다. catalog 참조는 주소에 미리보기 파일의 이름이 남아 있다.
      [`${side}SourceName${suffix}`]: getSelectedUpload(slot, record.uploads, record.candidateSelections, slots)?.file?.name,
      [`${side}Geometry${suffix}`]: geometry[slotId],
      [`${side}Stretch${suffix}`]: stretch[slotId],
      [`${side}Insets${suffix}`]: insets[slotId],
      [`${side}Markers${suffix}`]: markers[slotId],
      [`${side}FlipX${suffix}`]: flipX?.[slotId],
    } as Partial<TemplatePreviewVisual>;
  };

  return {
    platform: record.platform,
    chatBackgroundColor: resolveUserTemplateColor(slots, "chat_background_color", record, template, template.defaults.chatBackground),
    mainBackgroundColor: resolveUserTemplateColor(slots, "main_background_color", record, template, template.defaults.mainBackground),
    tabBackgroundColor: resolveUserTemplateColor(slots, "tab_background", record, template, template.defaults.tabBackground),
    myBubbleTextColor: resolveUserTemplateColor(slots, "chat_bubble_me_color", record, template, template.defaults.mainTitle),
    friendBubbleTextColor: resolveUserTemplateColor(slots, "chat_bubble_you_color", record, template, template.defaults.mainTitle),
    myBubbleFillColor: template.defaults.myBubble,
    friendBubbleFillColor: template.defaults.friendBubble,
    chatBackgroundImage: resolveUserTemplateImage(slots, "chat_background", record, templateId, template, uploadPreviewUrls),
    mainBackgroundImage: resolveUserTemplateImage(slots, "main_background", record, templateId, template, uploadPreviewUrls),
    tabBackgroundImage: resolveUserTemplateImage(slots, "tab_background_image", record, templateId, template, uploadPreviewUrls),
    ...bubblePreviewFields("bubble_me_1", "myBubble", ""),
    ...bubblePreviewFields("bubble_me_2", "myBubble", "2"),
    ...bubblePreviewFields("bubble_you_1", "friendBubble", ""),
    ...bubblePreviewFields("bubble_you_2", "friendBubble", "2"),
    chatInput: resolveChatInputColors((role, fallback) => resolveUserTemplateColor(slots, role, record, template, fallback), record.platform, template),
    profileImage: resolveUserTemplateImage(slots, "profile_image_1", record, templateId, template, uploadPreviewUrls),
    mainHeaderColor: resolvePreviewHeaderColor(record.platform, () => resolveUserTemplateColor(slots, "main_header_color", record, template, template.defaults.mainHeader)),
    mainHeaderForegroundColor: resolveUserTemplateColor(slots, "main_header_foreground_color", record, template, template.defaults.mainTitle),
    bodyCellColor: resolveUserTemplateColor(slots, "main_body_cell_color", record, template, template.defaults.mainBackground),
    titleColor: resolveUserTemplateColor(slots, "main_title_color", record, template, template.defaults.mainTitle),
    descriptionColor: resolveUserTemplateColor(slots, "main_description_color", record, template, template.defaults.mainBody),
    paragraphColor: resolveUserTemplateColor(slots, "tab_paragraph_color", record, template, template.defaults.mainBody),
    sectionTitleColor: resolveUserTemplateColor(slots, "main_section_title_color", record, template, template.defaults.mainTitle),
    bodyCellBorderColor: resolveUserTemplateColor(slots, "main_body_cell_border_color", record, template, withThemeColorAlpha(template.defaults.mainTitle, 0.2)),
    unreadColor: resolveUserTemplateColor(slots, "chat_unread_count_color", record, template, template.accent),
    profileImage2: resolveUserTemplateImage(slots, "profile_image_2", record, templateId, template, uploadPreviewUrls),
    profileImage3: resolveUserTemplateImage(slots, "profile_image_3", record, templateId, template, uploadPreviewUrls),
    profileImageFull: resolveUserTemplateImage(slots, "profile_image_full_1", record, templateId, template, uploadPreviewUrls),
    tabIcons: buildTabIconUrls((role) => resolveUserTemplateImage(slots, role, record, templateId, template, uploadPreviewUrls)),
  };
}

function resolveUserTemplateColor(slots: ThemeAssetSlot[], role: ThemeResourceRole, record: UserTemplateRecord, template: ThemeTemplate, fallback: string) {
  const resolve = (readRole: ThemeResourceRole) => {
    const slot = findSlotByRole(slots, readRole);
    return getResolvedColor(slot, record.colors, record.candidateSelections, template.id, template, slots);
  };
  return resolvePlatformPreviewColor(resolve, role, fallback, record.platform);
}

function resolveUserTemplateImage(slots: ThemeAssetSlot[], role: ThemeResourceRole, record: UserTemplateRecord, templateId: ThemeTemplate["id"], template: ThemeTemplate, uploadPreviewUrls: Record<string, string>) {
  const slot = findSlotByRole(slots, role);
  const selectedUpload = getSelectedUpload(slot, record.uploads, record.candidateSelections, slots);
  if (selectedUpload) return uploadPreviewUrls[selectedUpload.id];
  return getSelectedCandidate(slot, record.candidateSelections, templateId, template)?.previewUrl ?? getResolvedAssetUrl(slot, record.uploads, record.candidateSelections, templateId, template, slots);
}

function findSlotByRole(slots: ThemeAssetSlot[], role: ThemeResourceRole) {
  return slots.find((slot) => slot.role === role);
}
