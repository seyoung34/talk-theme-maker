import type { BackgroundSourcePair } from "@/components/project/slotCapabilities";
import type { SlotColorState, SlotEditorSharedProps } from "@/components/project/slot-editor/types";
import type { ThemeAssetSlot } from "@/lib/theme/templates";

/**
 * 색상 편집기에 줄 자동 맞춤·대비 상태.
 *
 * 평면 props는 **선택 슬롯** 기준이다. 배경 짝은 선택 슬롯이 이미지 슬롯이라, 색상 모드에 그대로
 * 넘기면 존재하지 않는 이미지 슬롯의 추천색·연동 여부를 색상 편집기가 읽는다. 색상 슬롯 기준 상태를
 * 따로 받았으면 그것을 쓴다.
 */
export function getSlotColorState(
  props: Pick<SlotEditorSharedProps, "recommendedColor" | "contrastWarning" | "imageColorPaletteError" | "isAutoColor" | "isToneColor" | "canApplyAutoColor" | "onApplyAutoColor" | "pairColorState">,
  slot: ThemeAssetSlot | undefined,
  pair: BackgroundSourcePair | null,
): SlotColorState {
  if (pair && slot?.id === pair.colorSlot.id && props.pairColorState) return props.pairColorState;
  return {
    recommendedColor: props.recommendedColor,
    contrastWarning: props.contrastWarning,
    imageColorPaletteError: props.imageColorPaletteError,
    isAutoColor: props.isAutoColor,
    isToneColor: props.isToneColor,
    canApplyAutoColor: props.canApplyAutoColor,
    onApplyAutoColor: props.onApplyAutoColor,
  };
}
