import type { EditableKind, UnsupportedTarget } from "./client";

export type EditChip =
  | { kind: "editable"; target: EditableKind; labelKo: string }
  | { kind: "unsupported"; target: UnsupportedTarget; labelKo: string; guideKo: string }
  | { kind: "direct"; labelKo: string; guideKo: string };
const labels: Record<UnsupportedTarget, string> = { "tab-icon": "탭 아이콘", "profile-icon": "프로필·테마 아이콘", "lock-screen": "잠금 화면", "main-background": "홈 배경", bubble: "말풍선", size: "크기" };
export function unsupportedTargetGuide(target: UnsupportedTarget): string {
  if (target === "bubble") return "이 테마는 말풍선과 캐릭터가 한 그림이라 캐릭터만 따로 바꿀 수 없어요.";
  if (target === "size") return "크기는 AI 없이 직접 조절할 수 있어요.";
  if (target === "main-background") return "홈 배경은 아직 말로 바꿀 수 없어요. 이미지를 직접 올려 바꿀 수 있어요.";
  return `${labels[target]}은 아직 말로 바꿀 수 없어요. 슬롯에서 직접 바꾸거나 처음부터 다시 만들어 주세요.`;
}
export function chipForSlot(slot: { id: string; role: string; kind: string }, ai: { hasPartnerImage: boolean; integrated: boolean }): EditChip {
  if (slot.kind === "color") return { kind: "direct", labelKo: "색", guideKo: "색은 AI 없이 바로 바꿀 수 있어요. 오른쪽 색 칸에서 고르세요." };
  const unsupported = (target: UnsupportedTarget): EditChip => ({ kind: "unsupported", target, labelKo: labels[target], guideKo: unsupportedTargetGuide(target) });
  if (["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"].includes(slot.role)) {
    if (ai.integrated) return unsupported("bubble");
    const partner = slot.role.startsWith("bubble_you") && ai.hasPartnerImage;
    return { kind: "editable", target: partner ? "partner" : "character", labelKo: partner ? "상대" : "캐릭터" };
  }
  if (slot.role === "chat_background") return { kind: "editable", target: "background", labelKo: "채팅 배경" };
  if (slot.role.startsWith("passcode_")) return unsupported("lock-screen");
  if (slot.role.startsWith("profile_image") || slot.role === "theme_icon") return unsupported("profile-icon");
  if (slot.role === "tab_background") return { kind: "direct", labelKo: "탭 배경", guideKo: "탭 배경은 슬롯에서 직접 바꿔 주세요." };
  if (slot.role.startsWith("bubble_")) return { kind: "direct", labelKo: "선택 말풍선", guideKo: "선택 말풍선은 직접 편집할 수 있어요." };
  if (slot.role.startsWith("tab_")) return unsupported("tab-icon");
  if (slot.role === "main_background") return unsupported("main-background");
  return { kind: "direct", labelKo: slot.role.startsWith("launcher_") ? "앱 아이콘" : slot.role === "splash" ? "시작 화면" : "이미지", guideKo: "이 이미지는 아직 말로 바꿀 수 없어요. 슬롯에서 직접 바꿔 주세요." };
}
