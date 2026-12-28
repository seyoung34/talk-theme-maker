import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { normalizeThemeTemplateId, type ThemeAssetSlot, type ThemeStartPayload, type ThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";
import { canDisableImageSlot, getDefaultSelectedCandidate, getImageAssetFallbackRole, getImageColorFallbackRole, getInitialSlotCandidateSelections, getSelectedCandidate, isImageSlotDisabled } from "./candidates";
import { getInheritedColorSourceSlot, getResolvedColor } from "./colorResolution";
import { getDefaultColor } from "./defaultColor";
import { getSelectedUpload, uploadEntryFileName } from "./sharedUploads";
import type { SlotCandidateSelections, SlotColors, SlotUploads, ThemeProjectState } from "./stateTypes";


export const themeProjectStorageKey = "kakaotalk-theme-maker:project-state:v1";

// Before theme_icon was visible, a lone launcher_background held the complete icon.
// A separately selected launcher layer identifies a custom compatibility set.
export function getLegacyLauncherBackground(
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  allSlots: ThemeAssetSlot[],
) {
  const background = allSlots.find(slot => slot.role === "launcher_background" && slot.platform === "android");
  if (!background || !getSelectedUpload(background, uploads, selections, allSlots)) return undefined;
  const hasLayers = allSlots.some(slot => slot.platform === "android" && slot.role.startsWith("launcher_")
    && slot !== background && getSelectedUpload(slot, uploads, selections, allSlots));
  return hasLayers ? undefined : background;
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
  // Launcher targets use shouldUseDerivedAssetSource. Older projects stored the
  // complete icon in launcher_background, so inherit a selected legacy upload only.
  if (slot.role === "launcher_background") return undefined;
  const legacyIcon = slot.platform === "android" && slot.role === "theme_icon";
  const fallbackRole = legacyIcon ? "launcher_background" : getImageAssetFallbackRole(slot.role);
  if (!fallbackRole) return undefined;
  if (legacyIcon && !getLegacyLauncherBackground(uploads, selections, allSlots)) return undefined;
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
        ...(parsed.publicOnly === true ? { publicOnly: true } : {}),
        systemTemplateId: typeof parsed.systemTemplateId === "string" ? parsed.systemTemplateId : undefined,
        systemTemplateBundleId: typeof parsed.systemTemplateBundleId === "string" ? parsed.systemTemplateBundleId : undefined,
        sourceSystemTemplateId: typeof parsed.sourceSystemTemplateId === "string" ? parsed.sourceSystemTemplateId : undefined,
        editMode: parsed.editMode === "admin" || parsed.editMode === "user" ? parsed.editMode : undefined,
        autosaveAction: parsed.autosaveAction === "resume" || parsed.autosaveAction === "replace" ? parsed.autosaveAction : undefined,
        ...(typeof parsed.handoffId === "string" && /^[\w-]{1,64}$/.test(parsed.handoffId) ? { handoffId: parsed.handoffId } : {}),
        ...(typeof parsed.aiJobId === "string" && parsed.aiJobId ? { aiJobId: parsed.aiJobId } : {}),
      };
    }
    return null;
  } catch {
    return null;
  }
}
