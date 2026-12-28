import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { applyDerivedColorTransform, getDerivedColorRule } from "@/lib/theme/project/colorInheritance";
import { getUnsetColorFallbackRole } from "@/lib/theme/project/platformColor";
import { type ThemeAssetSlot, type ThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";
import { getDefaultSelectedCandidate, getSelectedCandidate } from "./candidates";
import { getDefaultColor } from "./defaultColor";
import type { SlotCandidateSelections, SlotColors } from "./stateTypes";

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

  // 아직 값이 없는(또는 자동이지만 계산 전인) 새 슬롯은 예전에 함께 쓰던 색을 읽는다. 기본값을 직접 고른 선택은 존중한다.
  const fallbackRole = getUnsetColorFallbackRole(slot.role, slot.platform);
  const selectedId = selections[slot.id];
  if (fallbackRole && (selectedId === undefined || selectedId === autoMainPaletteCandidateId)) {
    const source = allSlots.find((candidate) => candidate.role === fallbackRole && candidate.platform === slot.platform);
    const color = getResolvedColor(source, colors, selections, templateId, template, allSlots);
    if (color) return color;
  }

  return getSelectedCandidate(slot, selections, templateId, template)?.colorValue ?? getDefaultColor(slot, templateId, template);
}
