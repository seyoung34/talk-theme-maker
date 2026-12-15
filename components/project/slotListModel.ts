import { getSlotCapabilities } from "@/components/project/slotCapabilities";
import type { SlotCandidateSelections, SlotUploads } from "@/components/project/projectModel";
import { getInheritedSourceSlot, getResolvedAssetUrl, getSelectedUpload, isImageSlotDisabled } from "@/lib/theme/project/state";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";

/**
 * 데스크톱 그룹 레일과 모바일 슬롯 목록이 같이 쓰는 목록 규칙.
 *
 * 두 컴포넌트가 숨길 슬롯·고급 옵션 분류·썸네일을 각자 계산해 모바일에서만 배경 짝의 색상 행이 보이고
 * 썸네일이 비던 어긋남이 있었다.
 */

/** 목록에 그릴 슬롯. 배경 짝의 색상 슬롯은 이미지 행의 색상 모드로 합쳐지므로 뺀다. */
export function getListSlots(slots: ThemeAssetSlot[], allSlots: ThemeAssetSlot[]) {
  return slots.filter((slot) => !getSlotCapabilities(slot, allSlots).hiddenInList);
}

export function splitSlotsByLevel(slots: ThemeAssetSlot[]) {
  return {
    basicSlots: slots.filter((slot) => slot.optionLevel !== "advanced"),
    advancedSlots: slots.filter((slot) => slot.optionLevel === "advanced"),
  };
}

/** 이미지 슬롯의 현재 적용 미리보기 URL(상속 반영). 색상 슬롯은 대상이 아니다. */
export function getSlotThumbnailUrl(
  slot: ThemeAssetSlot,
  uploads: SlotUploads,
  selections: SlotCandidateSelections,
  templateId: ThemeTemplateId,
  template: ThemeTemplate,
  allSlots: ThemeAssetSlot[],
  uploadPreviewUrls: Record<string, string>,
): string | undefined {
  if (slot.kind === "color" || isImageSlotDisabled(slot, selections)) return undefined;
  const sourceSlot = getInheritedSourceSlot(slot, uploads, selections, templateId, template, allSlots) ?? slot;
  const upload = getSelectedUpload(sourceSlot, uploads, selections, allSlots);
  if (upload) return uploadPreviewUrls[upload.id];
  return getResolvedAssetUrl(sourceSlot, uploads, selections, templateId, template, allSlots);
}
