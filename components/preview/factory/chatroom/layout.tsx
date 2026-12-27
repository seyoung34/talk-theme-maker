"use client";

import type { BubbleSlot, ThemeResourceRole } from "@/lib/theme/types";

export type Hotspot = {
  slotId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** `sampleMessages`의 인덱스. 어느 메시지를 고칠지 판별한다. */
  messageIndex: number;
};

/** 미리보기 전용 문구 덮어쓰기(메시지 인덱스 → 문구). 테마 데이터와 내보내기에는 들어가지 않는다. */
export type ChatMessageTexts = Partial<Record<number, string>>;

/** 이모지만 있는 말풍선은 문구 수정 대상이 아니다. 판정은 덮어쓴 값이 아니라 기본 문구로 한다. */
export function isEditableChatMessage(messageIndex: number) {
  const message = sampleMessages[messageIndex];
  return Boolean(message) && !/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+$/u.test(message.text);
}


export const previewCanvasWidth = 1080;

export const previewCanvasHeight = 2123;

export const minScrollCanvasHeight = 3180;

// v2-ext: reserve enough canvas space for the floating pill input rather than a flat bottom strip.
export const inputBarHeightRatio = 104 / 1600;

export const inputBarHeight = Math.round(previewCanvasHeight * inputBarHeightRatio);


// v2-ext: keep the first sender label and avatar below the lowered platform header.
export const canvasTopInset = 212;

export const canvasBottomInset = inputBarHeight + 58;


// v2-ext: iOS header capsules are always translucent white
export const chatroomHeaderButtonBackground = "rgba(255, 255, 255, 0.10)";

export const bubbleLeftInset = 44;

// v2-ext: keep sent bubbles close to the right phone edge with a narrow safe inset.
export const bubbleRightInset = 24;


/**
 * 대화 맨 아래의 홍보 겸 늘어남 확인용 말풍선. 가장 긴 줄과 많은 줄 수로 가로·세로 9-slice를 함께 본다.
 * 한글 글꼴은 폭이 고르지 않으므로 오른쪽 변을 닫는 상자는 쓰지 않고, 그림은 폭이 같은 ■·□만으로 만든다.
 */
const talkThemeArt = [
  "━━━━━━━━━━━━━━━━━━",
  "■■■■■□■■■■■",
  "□□■□□□□□■□□",
  "□□■□□□□□■□□",
  "□□■□□□□□■□□",
  "",
  "T A L K  T H E M E",
  "내 손으로 만드는 나만의 카톡 테마",
  "━━━━━━━━━━━━━━━━━━",
  "💬 말풍선 늘어남 체크",
  "↔ 가로: 끝까지 쭉 늘려도 모서리는 그대로",
  "↕ 세로: 길게 늘려도 테두리는 매끈하게",
  "",
  "지금 TalkTheme에서 만들어 보기 ✨",
].join("\n");

/**
 * 프리뷰 대화 샘플.
 *
 * 길이를 일부러 들쭉날쭉하게 잡았다. 말풍선은 글자 수에 따라 늘어나는데, 모든 문장이 비슷한
 * 길이면 **사용자가 확인할 수 있는 상태가 하나뿐**이 된다. 특히 9-slice 편집(stretch 선과 글자
 * 여백)의 실수는 짧은 말풍선에서는 거의 드러나지 않고 여러 줄로 늘어날 때 보인다.
 *
 * 실제 대화도 "ㅇㅇ" 같은 초단문과 한 문단짜리가 섞이므로, 편차를 주면 자연스러움이 떨어지는
 * 게 아니라 오히려 올라간다.
 *
 * 규칙 두 가지를 지킨다.
 *
 * 1. **네 슬롯(me_1/me_2/you_1/you_2) 각각이 보통 길이로 최소 한 번 나온다.** 극단만 있으면
 *    "내가 만든 말풍선이 예쁜가"를 판단할 수 없다. 극단은 확인용이지 감상용이 아니다.
 * 2. **내 쪽과 상대 쪽 모두 여러 줄로 늘어나는 예가 있다.** 한쪽만 있으면 반대쪽 말풍선의
 *    세로 확장을 못 본다.
 *
 * `_2`는 같은 사람이 이어서 보낸 연속형이므로 바로 앞 메시지와 발신자가 같아야 한다.
 */
export const sampleMessages = [
  { role: "bubble_you_1" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", time: "17:12", text: "오늘 날씨 완전 좋다! 산책하기 딱이야 ☺️" },
  { role: "bubble_you_2" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", time: "17:12", text: "퇴근하고 뭐 해?" },
  { role: "bubble_me_1" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", time: "17:14", text: "딱히 약속 없어. 바람 좀 쐬고 싶긴 해" },
  { role: "bubble_me_2" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", time: "17:14", text: "아 맞다, 저번에 말한 전시회 이번 주말까지래! 시간 괜찮으면 같이 갈래?" },
  { role: "bubble_you_1" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", time: "17:15", text: "😍" },
  { role: "bubble_you_2" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", time: "17:15", text: "완전 좋아. 토요일 2시 어때?" },
  { role: "bubble_me_1" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", time: "17:16", text: "ㅇㅇ" },
  { role: "bubble_me_2" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", time: "17:16", text: "예매는 내가 해둘게" },
  { role: "bubble_you_1" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", time: "17:18", text: "역시 든든하다\n끝나고 근처에서 저녁도 먹자\n떡볶이랑 파스타 중에 골라줘, 나는 둘 다 좋아" },
  { role: "bubble_me_1" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", time: "17:20", text: "떡볶이! 치즈 추가는 필수지 ㅎㅎ" },
  { role: "bubble_you_1" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", time: "17:21", text: "ㅋㅋ" },
  { role: "bubble_me_1" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", time: "17:21", text: "왜 웃어" },
  { role: "bubble_me_2" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", time: "17:21", text: "진심이야" },
  { role: "bubble_you_1" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", time: "17:22", text: "아니 지난번에도 치즈 두 번 추가했잖아. 사장님이 우리 얼굴 외우셨을걸?" },
  { role: "bubble_you_2" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", time: "17:22", text: "그래도 맛있었으니까 인정" },
  { role: "bubble_me_1" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", time: "17:24", text: "인정 👍" },
  { role: "bubble_you_1" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", time: "17:30", text: "근데 너 카톡 화면 뭐야? 아까 옆에서 봤는데 말풍선 귀엽더라" },
  { role: "bubble_me_1" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", time: "17:31", text: "아 그거 내가 만든 테마야" },
  { role: "bubble_me_2" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", time: "17:31", text: "배경이랑 말풍선, 탭 아이콘까지\n직접 골라서 바꿨어" },
  { role: "bubble_you_1" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", time: "17:32", text: "헐 그런 것도 돼?" },
  { role: "bubble_you_2" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", time: "17:32", text: "어려운 거 아니야? 나 디자인 하나도 모르는데" },
  { role: "bubble_me_1" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", time: "17:33", text: "사진 올리고 색만 고르면 끝이야\n안드로이드랑 아이폰 둘 다 만들 수 있어" },
  { role: "bubble_you_1" as ThemeResourceRole, slot: "you" as BubbleSlot, mine: false, author: "수아", time: "17:34", text: "나도 알려줘!!" },
  { role: "bubble_me_1" as ThemeResourceRole, slot: "me" as BubbleSlot, mine: true, author: "나", time: "17:35", text: talkThemeArt },
];
