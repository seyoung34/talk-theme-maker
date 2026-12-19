import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { baseCandidateId } from "@/lib/theme/role/ownedId";
import { type ThemeAssetSlot, type ThemeSlotCandidate, type ThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleSlot, ThemeResourceRole } from "@/lib/theme/types";
import { getDefaultColor } from "./defaultColor";
import type { SlotCandidateSelections } from "./stateTypes";

export { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";

export const disabledImageCandidateId = "__none__";

/** 눌림·선택 색을 기준 색 연동으로 되돌리는 후보. 고르면 `colors[slot.id]`를 지운다. */
export const linkedColorCandidateId = "__linked-color__";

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

export function canDisableImageSlot(slot: ThemeAssetSlot | undefined) {
  return Boolean(slot && slot.kind !== "color" && (getImageColorFallbackRole(slot.role) || slot.section === "passcode"));
}

export function isImageSlotDisabled(slot: ThemeAssetSlot | undefined, selections: SlotCandidateSelections) {
  return Boolean(slot && canDisableImageSlot(slot) && selections[slot.id] === disabledImageCandidateId);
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
