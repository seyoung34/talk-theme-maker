import { normalizeLegacyColorOverrides } from "@/lib/theme/project/legacyOverrides";
import { getSelectedSharedSlotEntry } from "@/lib/theme/project/state";
import type { RemoteSlotUploads, SystemTemplateMetadataRecord } from "@/lib/theme/systemTemplates";
import { tabIconPreviewRoles } from "@/lib/theme/systemTemplates/preview";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";

/** 저장된 variant를 열 때 먼저 받을 슬롯. 갤러리 예열과 편집기가 같은 계산을 써야 요청이 합쳐진다. */
export function planSystemTemplatePreview(record: SystemTemplateMetadataRecord) {
  const { candidateSelections } = normalizeLegacyColorOverrides(record.platform, record.overrides.colors, record.overrides.candidateSelections, {
    templateId: record.baseTemplateId,
    template: getThemeTemplate(record.baseTemplateId),
    slots: getThemeSlots(record.platform),
  });
  return { previewSlotIds: getInitialPreviewSlotIds(record.platform, record.overrides.uploadRefs, candidateSelections) };
}

/**
 * 편집기를 열기 전에 받아 둘 슬롯. 순서가 곧 우선순위다.
 *
 * 탭 아이콘도 포함한다. 편집기는 친구 화면으로 열리고 그 화면 하단에 탭 바가 그대로 보이므로,
 * 아이콘이 늦게 오면 사용자는 시스템 템플릿이 아니라 기본 아이콘을 첫인상으로 본다. 갤러리 모달은
 * 같은 아이콘을 일부러 뒤로 미루지만(잠깐 보고 닫는 화면이라), 편집기의 첫 화면은 "이 템플릿이
 * 이렇게 생겼다"는 판단 자체가 된다.
 *
 * 공유 그룹 전체를 받지 않는다. 선택 ID는 원격 ref만으로 owner를 찾을 수 있으므로 그 bucket만
 * hydration한다. 선택이 없는 옛 레코드는 프리뷰 해석과 동일하게 자기 bucket의 첫 파일을 쓴다.
 */
export function getInitialPreviewSlotIds(
  platform: ThemePlatform,
  uploadRefs: RemoteSlotUploads,
  candidateSelections: Record<string, string | undefined>,
) {
  const slots = getThemeSlots(platform);
  const roleOrder: ThemeResourceRole[] = [
    "chat_background",
    "main_background",
    "tab_background_image",
    "bubble_me_1",
    "bubble_you_1",
    // 연속 메시지 말풍선(`_2`)도 첫 화면 대상이다. 채팅방 프리뷰의 표본 대화 6개 중 4개가 이
    // 역할을 쓰기 때문에, 빼면 말풍선 그룹을 눌러 on-demand hydration이 돌기 전까지 그 4개만
    // 기본 말풍선으로 남는다 — 사용자에게는 "일부만 반영이 안 된다"로 보인다.
    // 대개 `_1`과 같은 업로드를 선택하므로 owner bucket이 겹쳐 Set에서 합쳐지고, 실제로 늘어나는
    // 요청은 `_2`에 다른 이미지를 쓴 템플릿뿐이다.
    "bubble_me_2",
    "bubble_you_2",
    "profile_image_1",
    ...tabIconPreviewRoles,
  ];
  const slotIds = roleOrder.flatMap((role) => {
    const slot = slots.find((candidate) => candidate.role === role);
    if (!slot) return [];
    const selected = getSelectedSharedSlotEntry(slot, uploadRefs, candidateSelections, slots);
    if (selected) return [selected.ownerSlotId];
    return uploadRefs[slot.id]?.length ? [slot.id] : [];
  });
  return Array.from(new Set(slotIds));
}
