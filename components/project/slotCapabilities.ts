import { getCandidateLayoutKind, type CandidateLayoutKind } from "@/components/project/candidateLayout";
import { getBackgroundSourcePair } from "@/components/project/projectImporterHelpers";
import { bubbleSlotFromRole, getBubblePairRole } from "@/lib/theme/project/state";
import {
  BACKGROUND_PAIR_IMAGE_ROLES,
  bubbleVariantFromRole,
  isBackgroundNoticeRole,
  isBubbleImageRole,
  isSplashComposeSlot,
  isTabIconFocusedRole,
  isTabIconRole,
} from "@/components/project/slotRoles";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import type { BubbleSlot } from "@/lib/theme/types";

export type BackgroundSourcePair = { imageSlot: ThemeAssetSlot; colorSlot: ThemeAssetSlot };

/**
 * 슬롯 하나가 편집기에서 어떻게 다뤄지는지 한 곳에서 선언한다.
 *
 * 그룹 레일·모바일 슬롯 목록·데스크톱/모바일 편집 패널·`ProjectImporterClient`가 `slot.role`/`slot.kind`
 * 조건을 각자 들고 있어서 같은 규칙을 열 곳 넘게 맞춰야 했다. 소비처는 이 값만 읽는다.
 */
export type SlotCapabilities = {
  kind: "color" | "image";
  /** 목록에 보이는 이름. 배경 짝 이미지 슬롯은 " 이미지" 접미사를 뗀다(색상 모드와 한 행으로 합쳐 보여 주기 때문). */
  displayLabel: string;
  /** 탭 아이콘의 일반/선택 구분 배지. 탭 아이콘이 아니면 없다. */
  badge?: "선택됨" | "일반";
  /** 이미지↔색상 전환을 함께 보여 주는 배경 짝. 짝이 없으면 null. */
  backgroundPair: BackgroundSourcePair | null;
  /** 이 슬롯의 이미지가 바뀌면 "색을 배경에 맞출까요" 안내를 띄우는가. */
  triggersBackgroundAutoColorNotice: boolean;
  isBubble: boolean;
  bubbleSlot: BubbleSlot | null;
  bubbleVariant: "first" | "group" | null;
  /** 말풍선 빌더·9-patch 편집기를 쓰는 슬롯. */
  editableInBubbleEditor: boolean;
  pairedBubbleRole: ThemeAssetSlot["role"] | undefined;
  /** Android 스플래시를 배경으로 합성하는 컨트롤을 붙이는가. */
  canComposeSplash: boolean;
  candidateLayout: CandidateLayoutKind;
  /** 후보 패널 상태(펼침 등)를 이어 가는 단위. 탭 아이콘은 슬롯을 바꿔도 같은 그룹으로 본다. */
  candidateContextKey: string;
  /** 슬롯 목록에서 그리지 않는 슬롯인가(배경 짝의 색상 슬롯은 이미지 행에 합쳐진다). */
  hiddenInList: boolean;
};

export function getSlotCapabilities(slot: ThemeAssetSlot, allSlots: readonly ThemeAssetSlot[]): SlotCapabilities {
  const backgroundPair = getBackgroundSourcePair(slot, allSlots as ThemeAssetSlot[]);
  const kind = slot.kind === "color" ? "color" : "image";
  return {
    kind,
    displayLabel: BACKGROUND_PAIR_IMAGE_ROLES.has(slot.role) ? slot.label.replace(/ 이미지$/, "") : slot.label,
    badge: isTabIconRole(slot.role) ? (isTabIconFocusedRole(slot.role) ? "선택됨" : "일반") : undefined,
    backgroundPair,
    triggersBackgroundAutoColorNotice: isBackgroundNoticeRole(slot.role),
    isBubble: isBubbleImageRole(slot.role),
    bubbleSlot: bubbleSlotFromRole(slot.role),
    bubbleVariant: bubbleVariantFromRole(slot.role),
    editableInBubbleEditor: Boolean(slot.editableInBubbleEditor),
    pairedBubbleRole: getBubblePairRole(slot.role),
    canComposeSplash: isSplashComposeSlot(slot),
    candidateLayout: getCandidateLayoutKind(slot),
    candidateContextKey: slot.group === "icons" ? "icons" : slot.id,
    hiddenInList: kind === "color" && backgroundPair !== null,
  };
}
