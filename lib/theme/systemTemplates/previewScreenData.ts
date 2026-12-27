/** 갤러리 DOM 폴백과 구운 Canvas 화면, 편집기 프리뷰가 공유하는 예시 자료. */

export const previewScreenIds = ["friends", "chats", "chatroom", "profile"] as const;
export type PreviewScreenId = (typeof previewScreenIds)[number];

export const previewLabels = {
  myProfile: "내 프로필",
  friends: "친구",
  recommend: "추천",
  updates: "업데이트 프로필 12",
  birthdays: "생일인 친구 4",
  chats: "채팅",
  profilePhoto: "기본 프로필 사진",
} as const;

/** 모달 하단에 그대로 노출되는 문구다. */
export const previewScreens: Array<{ id: PreviewScreenId; label: string }> = [
  { id: "friends", label: previewLabels.friends },
  { id: "chats", label: "채팅목록" },
  { id: "chatroom", label: "채팅방" },
  { id: "profile", label: "프로필" },
];

/** 탭바와 채팅 목록의 안읽음 배지 색. 편집기 프리뷰(`ThemeScreensPreview`)의 배지와 같은 고정색이며 글자는 흰색이다. */
export const previewBadgeColor = "#ff6b37";

/** 편집기 채팅방 프리뷰와 같은 제목·입력 안내·메시지 시작 높이(폭에 대한 비율). */
export const chatroomPreviewTitle = "채팅방";
export const chatroomPreviewPlaceholder = "사용자 입력";
export const chatroomPreviewContentTopRatio = 274 / 1080;

export const friendsBadge = "12";
const tabs = [
  { key: "friends", label: previewLabels.friends, badge: friendsBadge },
  { key: "chats", label: previewLabels.chats, badge: "8" },
  { key: "now", label: "Now" },
  { key: "shopping", label: "쇼핑" },
  { key: "more", label: "더보기" },
] as const;
export type PreviewTabKey = (typeof tabs)[number]["key"];
export const previewTabs: ReadonlyArray<{ key: PreviewTabKey; label: string; badge?: string }> = tabs;

export const updateProfileNames = [previewLabels.myProfile, "수아", "하늘", "준서", "서연"];

export const friendBirthdayRows = [
  { name: "수아", sub: "오늘도 좋은 하루 ☺️" },
  { name: "정하늘", sub: "주말엔 아무것도 안 하기" },
  { name: "이준서", sub: "제주 바다 보고 오는 중 🌊" },
];

// 편집기 친구 탭은 화면이 커서 한 줄을 더 보여 준다("생일인 친구 4").
export const editorFriendRows = [...friendBirthdayRows, { name: "박서연", sub: "커피 수혈 중 ☕" }];

const suaChat = { name: "수아", message: "토요일 2시에 전시회 앞에서 보자!", time: "09:40" };
const familyChat = { name: "가족 단톡방", message: "엄마: 저녁 몇 시에 올 거야?", time: "어제" };
const haneulChat = { name: "정하늘", message: "어제 그 영상 봤어? 아직도 웃겨 ㅋㅋㅋ", time: "어제" };

export const chatListPreviewRows = [
  { ...suaChat, unread: 2 },
  { ...familyChat, unread: 5 },
  { ...haneulChat, unread: 0 },
  { name: "이준서", message: "내일 회의 자료 공유할게요", time: "화요일", unread: 0 },
];

// 편집기는 목록 길이와 읽지 않은 수가 모달·구운 화면과 다르다.
export const editorChatRows = [
  { ...suaChat, unread: 0 },
  { ...familyChat, unread: 5 },
  { ...haneulChat, unread: 1 },
  { name: "동아리 모임", message: "이번 주 토요일에 다 같이 모이자~", time: "어제", unread: 3 },
  { name: "이준서", message: "오늘 저녁에 시간 괜찮아?", time: "화요일", unread: 0 },
  { name: "박서연", message: "고마워 진짜ㅠㅠ 다음에 내가 살게", time: "월요일", unread: 0 },
];

/**
 * 연속 메시지 두 쌍(you_1→you_2, me_1→me_2)으로 구성해 bubble_me_1/2, bubble_you_1/2 네 슬롯이
 * 모두 보이게 한다. variant 2는 "_2"(연속 메시지 변형) 에셋을 쓴다.
 */
export const chatroomPreviewMessages: Array<{ mine: boolean; variant: 1 | 2; text: string; time: string }> = [
  { mine: false, variant: 1, text: "오늘 저녁 뭐 먹지 ㅋㅋ", time: "5:41" },
  { mine: false, variant: 2, text: "떡볶이 어때?", time: "5:41" },
  { mine: true, variant: 1, text: "콜 좋아 ㅎㅎ", time: "5:42" },
  { mine: true, variant: 2, text: "6시에 보자!", time: "5:42" },
];

/** 광고 예시 영역. 테마와 무관한 고정 UI라 색을 테마에서 가져오지 않는다. */
export const previewAdBanner = {
  ariaLabel: "카카오톡 광고 예시 영역",
  title: "카카오톡 채널의 새로운 소식",
  description: "테마와 무관한 광고 예시 영역입니다.",
  badge: "AD",
};

/**
 * 굽는 크기. 모달 목업은 `aspect-9/19.5`로 최대 540px 높이까지 커진다.
 * 논리 크기를 표시 크기에 맞추고 실제 픽셀만 2배로 올려 큰 화면에서도 흐리지 않게 한다.
 */
export const previewScreenSize = { width: 250, height: 542, deviceScale: 2 } as const;
