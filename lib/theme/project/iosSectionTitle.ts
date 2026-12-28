import { autoMainPaletteCandidateId, autoToneCandidateId, legacyAutoMainSurfaceCandidateId } from "@/lib/theme/autoColor";
import type { SlotCandidateSelections, SlotColors } from "@/lib/theme/project/stateTypes";
import { baseCandidateId, rebaseOwnedId } from "@/lib/theme/role/ownedId";

/**
 * iOS 섹션 제목 색(`ios-main-section-title-color`)이 나중에 생기면서 필요해진 호환 규칙 모음.
 *
 * 이 슬롯이 없던 때의 iOS는 상태 메시지 색을 섹션 제목에 함께 썼고, Android는 같은 role을 따로 갖고 있었다.
 * 그래서 이 슬롯을 모르는 저장본·시스템 템플릿·엔진 결과가 남아 있다. 여는 경로마다 규칙이 갈라지지 않게 여기서만 정한다.
 */
export const iosSectionTitleSlotId = "ios-main-section-title-color";
const androidSectionTitleSlotId = "android-main-section-title-color";
const iosDescriptionSlotId = "ios-main-description-color";

type ColorValues = { colors: SlotColors; candidateSelections: SlotCandidateSelections };

/** 이 슬롯을 모르던 앱이 쓴 값인가. 지금 앱은 색이나 선택 중 하나를 항상 남기므로 "값을 지움"과 섞이지 않는다. */
export function predatesIosSectionTitle({ colors, candidateSelections }: ColorValues) {
  return colors[iosSectionTitleSlotId] === undefined && candidateSelections[iosSectionTitleSlotId] === undefined;
}

/** 정해진 색이 없는가. 색 없는 "자동"은 여는 쪽이 채운 시작 선택일 뿐이라 값으로 치지 않는다. */
export function lacksIosSectionTitleColor({ colors, candidateSelections }: ColorValues) {
  const selected = candidateSelections[iosSectionTitleSlotId];
  return !colors[iosSectionTitleSlotId] && (selected === undefined || selected === autoMainPaletteCandidateId);
}

/**
 * iOS에 정해진 색이 없고 Android에 있으면 Android의 색과 선택을 이어받는다.
 * 합치기 **전에** 불러야 한다. iOS의 빈 "자동"이 남아 있으면 병합에서 이겨 두 플랫폼 색을 모두 다시 계산한다.
 */
export function inheritAndroidSectionTitle<T extends ColorValues>(ios: T, android: ColorValues): T {
  const color = android.colors[androidSectionTitleSlotId];
  if (!color || !lacksIosSectionTitleColor(ios)) return ios;
  const selected = android.candidateSelections[androidSectionTitleSlotId];
  const candidateSelections = { ...ios.candidateSelections };
  if (selected === undefined) delete candidateSelections[iosSectionTitleSlotId];
  else candidateSelections[iosSectionTitleSlotId] = rebaseOwnedId(selected, androidSectionTitleSlotId, iosSectionTitleSlotId) ?? selected;
  return { ...ios, colors: { ...ios.colors, [iosSectionTitleSlotId]: color }, candidateSelections };
}

/**
 * 이 슬롯이 없던 사용자 iOS 저장본에서, 직접 고른 상태 메시지 색을 섹션 제목에도 남긴다.
 * 자동·추천 톤으로 정해진 색은 복사하지 않는다. 복사하면 배경을 바꿔도 섹션 제목이 따라오지 않는다.
 */
export function copyPickedDescriptionToSectionTitle<T extends ColorValues>(ios: T): T {
  if (!predatesIosSectionTitle(ios)) return ios;
  const color = ios.colors[iosDescriptionSlotId];
  const selected = ios.candidateSelections[iosDescriptionSlotId];
  if (!color || !selected || [autoMainPaletteCandidateId, autoToneCandidateId, legacyAutoMainSurfaceCandidateId].includes(selected)) return ios;
  return {
    ...ios,
    colors: { ...ios.colors, [iosSectionTitleSlotId]: color },
    candidateSelections: { ...ios.candidateSelections, [iosSectionTitleSlotId]: baseCandidateId(iosSectionTitleSlotId) },
  };
}
