import { androidInstallNotice } from "./install";

export type GuidePlatform = "android" | "ios";

export type GuideStep = {
  title: string;
  body: string;
  note?: string;
  officialHelp?: boolean;
};

export type GuideSection = {
  id: string;
  title: string;
  summary: string;
  steps?: GuideStep[];
};

// 쉬운(이미지 중심) 가이드용 주석. 좌표는 스크린샷 기준 상대값(0~1)이라 리사이즈에도 위치가 유지된다.
export type EasyAnnotation = {
  kind: "highlight" | "pin";
  x: number;
  y: number;
  w?: number;
  h?: number;
  label?: string;
};

/**
 * 쉬운 가이드 스텝의 화면 자료.
 *
 * 영상에 `poster`를 **필수**로 둔다. 축소 모션 설정에서는 영상 대신 이 이미지만 보여주고,
 * 재생이 막히거나 실패했을 때도 같은 이미지로 되돌리기 때문이다. 없으면 두 경우 모두 빈
 * 화면이 남는다. 예전 타입은 `poster`가 선택이라 빠뜨리면 영상 URL이 `<img src>`로 들어가
 * 조용히 깨졌다.
 *
 * 영상 규격: 16:9(1920×1080). 카드가 `aspect-[16/9]` + `object-cover`라 다른 비율을 넣으면
 * 오류 없이 잘리기만 한다. 무음이므로 오디오 트랙은 넣지 않는다.
 *
 * 용량은 **클립당 1.5MB 이하**로 맞춘다. 스텝마다 영상을 달면 페이지 하나가 수 MB가 되고,
 * 가이드를 여는 사람 상당수가 테마를 적용하려는 모바일 데이터 환경이다. 렌더러가
 * `preload="none"`으로 실제로 본 스텝만 받게 하지만, 그건 상한을 대신하지 못한다.
 */
export type EasyStepMedia = ({ type: "image"; src: string } | { type: "video"; src: string; poster: string }) & {
  /**
   * CSS `aspect-ratio` 값. 기본은 데스크톱 편집기 규격인 `"16 / 9"`다.
   *
   * 카드가 `object-cover`로 그리므로 **소스 비율과 어긋나면 오류 없이 잘리기만 한다.** 세로 자료를
   * 16:9 칸에 넣으면 위아래가 통째로 사라지는데 아무도 알려주지 않는다. 그래서 자료가 자기 비율을
   * 들고 다니게 하고, 카드는 그 값을 따른다.
   */
  aspect?: string;
  /**
   * 이 화면 자료에 붙는 주석. 좌표가 0~1 상대값이라 **자료가 바뀌면 의미가 없어진다** —
   * 데스크톱에서 오른쪽 위였던 버튼이 모바일에서는 아래쪽 시트 안에 있다. 그래서 스텝이 아니라
   * 자료에 붙인다.
   */
  annotations?: EasyAnnotation[];
};

/** 실기기 스크린샷 한 장. `highlight`는 눌러야 할 곳이며 이미지 기준 0~1 상대값이다. */
export type GuideShot = {
  src: string;
  caption: string;
  highlight: { x: number; y: number; w: number; h: number };
};

export type EasyStep = {
  title: string;
  caption: string;
  officialHelp?: boolean;
  /** 순서대로 따라 하는 하위 동작. */
  actions?: string[];
  /** 넓은 화면(데스크톱)에서 쓰는 자료. */
  media?: EasyStepMedia;
  /**
   * 좁은 화면에서 대신 쓰는 자료. 없으면 `media`를 그대로 쓴다.
   *
   * 폰으로 가이드를 보는 사람은 대개 **폰으로 편집도 한다.** 데스크톱 편집기 화면을 390px 폭
   * 카드에 넣으면 글자를 읽을 수 없고, 읽었더라도 자기 화면에 없는 UI라 따라 할 수가 없다.
   */
  mobileMedia?: EasyStepMedia;
  /**
   * 스텝 안에 접어 두는 심화 내용.
   *
   * 말풍선의 stretch·content 영역처럼 **처음 만드는 사람에게는 필요 없지만 한 번 막히면
   * 반드시 찾게 되는** 내용이 있다. 스텝 본문에 펼쳐 두면 8스텝 전체가 무거워져 "그대로 따라
   * 하면 된다"는 인상이 깨지고, 아래 상세 섹션으로만 보내면 문맥에서 멀어져 못 찾는다.
   *
   * 접어서 그 자리에 두면 둘 다 피한다. 기본은 닫혀 있고, 필요한 사람만 편다.
   */
  details?: EasyDetail[];
  hardStep?: boolean;
  /** 화면을 하나씩 대조하며 따라 하는 단계의 스크린샷. 순서가 곧 누르는 순서다. */
  shots?: GuideShot[];
};

/** 접힌 심화 항목. 제목만 보이고 펴야 본문이 나온다. */
export type EasyDetail = Pick<EasyStep, "media" | "mobileMedia"> & {
  title: string;
  body: string;
};

export type PlatformGuide = {
  label: string;
  sections: GuideSection[];
  fileSteps: EasyStep[];
};

export const editingSteps: EasyStep[] = [
  {
    title: "마음에 드는 템플릿 고르기",
    caption: "마음에 드는 테마를 고르고 미리보기를 넘겨 봐요. ‘선택한 템플릿으로 시작’을 눌러요.",
    details: [
      {
        title: "AI 테마 생성으로 시작하려면",
        media: { type: "video", src: "/guide/editor/ai-create.mp4", poster: "/guide/editor/ai-create-poster.webp" },
        mobileMedia: { type: "video", src: "/guide/editor/ai-create-mobile.mp4", poster: "/guide/editor/ai-create-mobile-poster.webp", aspect: "9 / 16" },
        body: "‘AI 테마 생성’에서 스타일을 고르거나 원하는 분위기를 적어요. 필요하면 참고 사진을 더하고 예상 크레딧을 확인한 뒤 ‘생성’을 눌러요. 결과는 편집기에서 확인해요.",
      },
      { title: "저장한 작업을 열려면", body: "‘내 템플릿’에서 ‘이어서 편집’을 눌러요." },
    ],
    media: {
      type: "video",
      src: "/guide/editor/template-gallery.mp4",
      poster: "/guide/editor/template-gallery-poster.webp",
      aspect: "16 / 9",
    },
    mobileMedia: {
      type: "video",
      src: "/guide/editor/template-gallery-mobile.mp4",
      poster: "/guide/editor/template-gallery-mobile-poster.webp",
      aspect: "9 / 16",
    },
  },
  {
    title: "바꿀 화면 고르기",
    caption: "친구·메인, 채팅·탭바, 채팅방에서 바꿀 곳을 눌러요. 더보기, 잠금화면, 공통 리소스도 꾸밀 수 있어요.",
    media: {
      type: "video",
      src: "/guide/editor/choose-screen.mp4",
      poster: "/guide/editor/choose-screen-poster.webp",
      aspect: "16 / 9",
    },
    mobileMedia: {
      type: "video",
      src: "/guide/editor/choose-screen-mobile.mp4",
      poster: "/guide/editor/choose-screen-mobile-poster.webp",
      aspect: "9 / 16",
    },
    details: [
      {
        title: "잠금화면도 꾸밀 수 있어요",
        body:
          "잠금화면은 배경과 숫자 암호 버튼을 함께 바꿔요. 버튼은 평소 모습과 눌렀을 때 " +
          "모습이 짝을 이뤄요. Android에서 패턴으로 잠금을 쓰고 있다면 숫자 버튼은 화면에 나오지 않아요.",
      },
      {
        title: "프로필과 앱 아이콘도 있어요",
        body:
          "프로필 기본 이미지는 작고 동그랗게 잘려요. 보여주고 싶은 부분이 가운데에 오게 " +
          "골라요. Android 앱 아이콘은 가장자리에 여백을 둔 정사각형이 안전해요.",
      },
    ],
  },
  {
    title: "색을 골라 바꾸기",
    caption: "‘내 테마’에서 쓰던 색을 골라요. ‘추천 색’을 누르면 자동으로 맞춘 색도 함께 바뀌어 전체 톤이 달라져요. 직접 정한 다른 색은 유지돼요. 흰색부터 검정까지는 ‘무채색’에서 골라요.",
    media: {
      type: "video",
      src: "/guide/editor/change-color.mp4",
      poster: "/guide/editor/change-color-poster.webp",
      aspect: "16 / 9",
    },
    mobileMedia: {
      type: "video",
      src: "/guide/editor/change-color-mobile.mp4",
      poster: "/guide/editor/change-color-mobile-poster.webp",
      aspect: "9 / 16",
    },
  },
  {
    title: "배경 고르기",
    caption: "‘이미지’에서 배경을 고르면 미리보기에 바로 보여요. 내 사진을 올릴 수도 있어요.",
    actions: [
      "‘배경’ 그룹에서 바꾸고 싶은 배경을 골라요. 메인과 채팅방을 따로 정할 수 있어요.",
      "‘이미지’로 전환하면 준비된 배경을 고를 수 있어요. 내 사진은 ‘업로드’로 넣어요.",
      // 모르면 못 넘어가는 지점이라 여기 적는다. 이미지가 깔려 있으면 색은 투명한 부분에만
      // 보여서, 색만 쓰려고 골랐는데 아무것도 안 바뀌는 것처럼 느껴진다.
      "배경을 색으로만 채우고 싶다면 ‘색상’으로 전환한 뒤 색을 골라요. 사진을 쓰려면 ‘이미지’로 전환해요.",
    ],
    media: {
      type: "video",
      src: "/guide/editor/pick-background.mp4",
      poster: "/guide/editor/pick-background-poster.webp",
      aspect: "16 / 9",
    },
    mobileMedia: {
      type: "video",
      src: "/guide/editor/pick-background-mobile.mp4",
      poster: "/guide/editor/pick-background-mobile-poster.webp",
      aspect: "9 / 16",
    },
    details: [
      {
        title: "어떤 사진이 배경으로 잘 어울릴까요",
        body:
          "선명한 원본 한 장을 준비해요. 세로로 긴 화면에 맞춰 잘려요. 반복되는 무늬가 아니라면 보여주고 싶은 부분을 " +
          "가운데에 두면 안전해요. 투명한 부분이 있으면 그 자리에는 배경 색이 비쳐요.",
      },
      {
        title: "배경을 바꿨더니 다른 색도 같이 바뀌었어요",
        body:
          "메인 배경 이미지를 바꾸면 평균색과 위아래 색을 살펴 관련 색을 맞춰 줘요. " +
          "직접 고친 색은 그대로 유지돼요. 추천 색은 필요할 때 다시 적용할 수 있어요.",
      },
    ],
  },
  {
    title: "탭 아이콘 바꾸기",
    caption: "아래쪽 탭 아이콘도 바꿀 수 있어요. 탭 하나에 평소 모습과 눌렀을 때 모습, 두 장이 짝을 이뤄요.",
    actions: [
      "‘채팅·탭바’ 화면에서 ‘탭 아이콘’ 그룹을 열어요.",
      "친구·채팅·Now·쇼핑·더보기처럼 바꾸고 싶은 탭을 골라요.",
      "평소 모습과 선택된 모습을 각각 넣어요. 배경이 비치는 PNG가 가장 잘 어울려요.",
    ],
    media: {
      type: "video",
      src: "/guide/editor/pick-icons.mp4",
      poster: "/guide/editor/pick-icons-poster.webp",
      aspect: "16 / 9",
    },
    mobileMedia: {
      type: "video",
      src: "/guide/editor/pick-icons-mobile.mp4",
      poster: "/guide/editor/pick-icons-mobile-poster.webp",
      aspect: "9 / 16",
    },
    details: [
      {
        title: "아이콘 이미지는 어떻게 준비하나요",
        body:
          "배경이 비치는 PNG가 가장 잘 어울려요. JPG도 넣을 수는 있지만 투명한 부분을 " +
          "담지 못해서 아이콘 뒤에 네모난 바탕이 남아요. 작은 그림을 크게 늘리면 흐려지니 " +
          "넉넉한 크기의 원본을 써요.",
      },
    ],
  },
  {
    title: "말풍선까지 내 취향으로",
    caption: "나와 상대의 첫 말풍선과 이어진 말풍선을 골라요. 기본 말풍선은 모두 네 종류예요.",
    actions: [
      "‘채팅방’ 화면에서 말풍선 그룹을 열어요.",
      "‘나의 첫 말풍선’은 첫 번째 말풍선, ‘나의 이어진 말풍선’은 이어서 보내는 말풍선이에요.",
      "상대 말풍선도 같은 방식으로 두 종류를 넣어요.",
      "모서리가 늘어나거나 글자가 말풍선 밖으로 나오면 아래 ‘말풍선을 더 다듬고 싶다면’을 펼쳐 봐요.",
      "채팅방 미리보기로 실제로 어떻게 보이는지 확인해요.",
    ],
    // 주석 달린 정지 화면을 대신한다. 좌표 주석은 그 스크린샷에 맞춰 손으로 맞춘 값이라
    // 화면이 바뀌면 조용히 엉뚱한 곳을 가리키는데, 영상은 커서가 직접 짚어 그 문제가 없다.
    media: {
      type: "video",
      src: "/guide/editor/edit-bubble.mp4",
      poster: "/guide/editor/edit-bubble-poster.webp",
      aspect: "16 / 9",
    },
    // 모바일이 데스크톱의 갑절 길이인 것은 연출이 아니라 화면 구조다. 모바일 패널은 슬롯을
    // 고를 때마다 목록이 접혀서, 데스크톱이 네 번 누르는 일을 여덟 번 눌러야 한다.
    mobileMedia: {
      type: "video",
      src: "/guide/editor/edit-bubble-mobile.mp4",
      poster: "/guide/editor/edit-bubble-mobile-poster.webp",
      aspect: "9 / 16",
    },
    details: [
      {
        title: "말풍선을 더 다듬고 싶다면",
        body:
          "말풍선은 글자 길이에 따라 늘어나야 해서, 이미지 어디를 늘릴지 알려줘야 해요. " +
          "말풍선을 고르면 나오는 ‘나만의 말풍선 만들기’에서 늘어나는 영역과 글자가 들어갈 영역을 조절할 수 있어요.",
      },
      {
        title: "모서리가 이상하게 늘어나요",
        body:
          "늘어나는 영역에 모서리가 들어가 있어서예요. 모서리는 그대로 두고 가운데의 " +
          "반복해도 티가 안 나는 부분만 늘어나게 잡으면 돼요.",
      },
      {
        title: "글자가 말풍선 밖으로 나와요",
        body:
          "글자 영역이 말풍선보다 넓게 잡혀 있어요. 말풍선 안쪽 여백을 남기고 좁히면 " +
          "긴 문장에서도 글자가 안쪽에 머물러요.",
      },
    ],
  },
];

// 원본(외장 드라이브의 guide-source/android-install-20261228)을 누를 곳 중심으로 잘라 720x760으로 구웠다.
function androidShot(file: string, caption: string, x: number, y: number, w: number, h: number): GuideShot {
  return { src: `/guide/android-install/${file}.webp`, caption, highlight: { x, y, w, h } };
}

const androidInstallShots: GuideShot[] = [
  androidShot("01-select-apk", "‘내 파일’에서 받은 APK 파일을 눌러요.", 0.04, 0.385, 0.91, 0.09),
  androidShot("02-open-with", "‘패키지 설치 프로그램’을 고르고 ‘한 번만’을 눌러요.", 0.11, 0.645, 0.31, 0.33),
  androidShot("03-install-prompt", "테마 이름을 확인하고 ‘설치’를 눌러요.", 0.61, 0.55, 0.2, 0.09),
  androidShot("04-unknown-source", "출처를 알 수 없는 앱 안내가 뜨면 ‘무시하고 설치’를 눌러요.", 0.15, 0.862, 0.31, 0.085),
  androidShot("05-play-protect-blocked", "Play 프로텍트가 차단하면 ‘확인’ 대신 ‘세부정보 더보기’를 눌러요.", 0.09, 0.645, 0.355, 0.08),
  androidShot("06-play-protect-anyway", "‘무시하고 설치하기’를 눌러요.", 0.1, 0.715, 0.31, 0.08),
  androidShot("07-install-complete", "설치가 끝나면 ‘열기’를 눌러요.", 0.61, 0.555, 0.2, 0.085),
  androidShot("08-apply-theme", "‘테마 적용하기’를 누른 뒤 카카오톡 테마 설정에서 새 테마를 골라 적용해요.", 0.035, 0.825, 0.93, 0.14),
];

const redownload = "같은 계정의 마이페이지 → 최근 테마 파일에서 완료 후 최대 7일간 다시 받을 수 있어요.";

function makeFileStep(options: string): EasyStep {
  return {
    title: "테마 파일 만들기",
    caption: "편집기 미리보기에서 사용할 기기를 골라요. 전환 버튼이 보이지 않으면 현재 기기를 확인해요.",
    actions: [
      "‘다운로드’를 눌러요. 휴대폰에서는 ··· → 다운로드를 열어요. 필요하면 로그인해요.",
      options,
      "무료 횟수 또는 필요한 크레딧을 확인하고 ‘테마 파일 받기’를 눌러요.",
      "접수될 때까지 창을 열어 둬요. ‘다운로드 작업이 접수됐어요’가 뜨면 닫아도 돼요.",
      "바로 완료되면 파일을 받아 다음 단계로 넘어가요. PC에서 만들었다면 QR 코드로 휴대폰에서 이어받아요.",
      redownload,
    ],
  };
}

export const guideContent: Record<GuidePlatform, PlatformGuide> = {
  android: {
    label: "Android",
    fileSteps: [
      {
        ...makeFileStep("갤럭시용 앱 이름을 확인하고 ‘내가 바로 설치’(.apk) 또는 ‘카카오톡으로 공유하기 쉬운 파일’(.zip)을 골라요."),
        media: {
          type: "video",
          src: "/guide/editor/export-dialog.mp4",
          poster: "/guide/editor/export-dialog-poster.webp",
          aspect: "16 / 9",
        },
        mobileMedia: {
          type: "video",
          src: "/guide/editor/export-dialog-mobile.mp4",
          poster: "/guide/editor/export-dialog-mobile-poster.webp",
          aspect: "9 / 16",
        },
      },
      {
        title: "설치하고 카톡에 적용하기",
        caption: androidInstallNotice,
        officialHelp: true,
        shots: androidInstallShots,
        hardStep: true,
        details: [
          {
            title: "만들 때마다 앱이 하나씩 늘어나요",
            body:
              "지금은 테마를 내보낼 때마다 별도의 테마 앱으로 설치돼요. 더 쓰지 않는 테마는 " +
              "기기 설정의 앱 목록에서 하나씩 지우면 돼요.",
          },
        ],
      },
    ],
    sections: [
      {
        id: "android-troubleshooting",
        title: "문제가 생겼을 때",
        summary: "내보내기를 다시 하기 전에 아래 항목을 먼저 확인해요.",
        steps: [
          { title: "아이콘이 흐림", body: "작은 이미지를 크게 확대한 경우예요. 여백이 있는 고해상도 정사각형 원본으로 교체해요." },
          { title: "말풍선 모서리가 늘어남", body: "모서리를 빼고 말풍선 가운데만 늘어나도록 조절해요." },
          { title: "APK 설치가 차단됨", body: "기기에 표시된 차단 이유와 Google 공식 안내를 확인해요.", officialHelp: true },
          { title: "적용 버튼이 동작하지 않음", body: "카카오톡 설치 여부를 확인하고 테마 앱을 종료한 뒤 다시 실행해요." },
        ],
      },
    ],
  },
  ios: {
    label: "iOS",
    fileSteps: [
      {
        ...makeFileStep("아이폰용 테마 이름을 확인해요. 파일은 .ktheme으로 만들어져요."),
        media: {
          type: "video",
          src: "/guide/editor/ios-make-file-desktop.mp4",
          poster: "/guide/editor/ios-make-file-desktop-poster.webp",
          aspect: "16 / 9",
        },
        mobileMedia: {
          type: "video",
          src: "/guide/editor/ios-make-file.mp4",
          poster: "/guide/editor/ios-make-file-poster.webp",
          aspect: "1206 / 2432",
        },
      },
      {
        title: "받은 파일 찾기",
        caption: "iPhone의 Safari에서 받은 경우를 예로 들게요.",
        actions: [
          "다운로드 확인 창이 뜨면 ‘다운로드’를 눌러요.",
          "Safari의 ‘다운로드’ 목록에서 받은 .ktheme 파일을 열어요.",
          redownload,
        ],
        hardStep: true,
        media: {
          type: "video",
          src: "/guide/editor/ios-download-file.mp4",
          poster: "/guide/editor/ios-download-file-poster.webp",
          aspect: "1206 / 2432",
        },
      },
      {
        title: "카카오톡으로 보내 적용하기",
        caption: "파일을 카카오톡에서 나에게 보내 적용해요.",
        actions: [
          "‘공유’에서 ‘카카오톡’을 선택하고 ‘나에게’ 보내요.",
          "채팅방에 도착한 파일의 ‘열기’를 누른 뒤 ‘테마 적용하기’를 눌러요.",
        ],
        hardStep: true,
        media: {
          type: "video",
          src: "/guide/editor/ios-apply-theme.mp4",
          poster: "/guide/editor/ios-apply-theme-poster.webp",
          aspect: "1206 / 2432",
        },
      },
    ],
    sections: [
      {
        id: "ios-troubleshooting",
        title: "문제가 생겼을 때",
        summary: "파일을 열거나 적용할 때 아래 항목을 확인해요.",
        steps: [
          { title: "공유 메뉴에 카카오톡이 없음", body: "카카오톡이 최신 상태인지 확인하고 공유 대상의 ‘더 보기’에서 카카오톡을 활성화해요." },
          { title: "테마 파일을 열 수 없음", body: "확장자가 .ktheme인지, 압축 파일 내부가 아니라 실제 파일을 선택했는지 확인해요." },
          { title: "일부 이미지만 보이지 않음", body: "원본 이미지를 다시 올리고 미리보기를 확인해요." },
          { title: "말풍선 글자가 잘림", body: "6단계의 ‘나만의 말풍선 만들기’에서 글자 영역을 말풍선 안쪽으로 맞춰요." },
        ],
      },
    ],
  },
};

export function isGuidePlatform(value: string | undefined): value is GuidePlatform {
  return value === "android" || value === "ios";
}
