# Factory 미리보기 이식 인벤토리

기준: 앱 `46cd7c6` (integration/factory-engine, #129/#135/#139/#141/#143 포함), 원본 `E:/talktheme-factory-v2`의 `feat/lock-tabs-judge-errors` `56c63cf531abeb4157789ebd1523ab44bfb8f309`. 아래 표의 앱 추가분은 최초 이식 전 비교이며 각 행의 차이는 대표적인 내용이다. 앱의 선택 슬롯과 테마 해석 계약은 유지한다.

| 앱 파일 | factory 대응 | 동일 / 앱 추가분과 목적 | factory 추가분 |
|---|---|---|---|
| components/preview/ChatroomPreview.tsx | src/talktheme/components/preview/ChatroomPreview.tsx | 다름: `onBack`은 편집기 뒤로 이동, `tt-selection` 및 focus 토큰은 선택 표시와 접근성; 역할 슬롯·플랫폼·편집값을 프로젝트에서 해석 | 헤더 및 입력바 플랫폼별 CSS, 입력바 뒤까지 스크롤, 프로필 로딩 및 그리기 |
| components/preview/PasscodePreview.tsx | 같은 경로 | 다름: 자체 모드·초기화 툴바와 폰 프레임, 대비 경고, 선택·포커스 토큰은 앱 편집 및 모바일 표시 | 외부 제어 모드·resetKey·경고 콜백, 기기 영역 채우기 |
| components/preview/CommonAssetsPreview.tsx | 같은 경로 | 다름: 선택 링은 앱 편집 계약 | 콘텐츠 색상 팔레트 및 선택 링 제거 |
| components/preview/ThemeScreensPreview.tsx | 같은 경로 | 다름: 선택 토큰, 컨테이너 기반 글자 크기는 선택 표시와 반응형 | 고정 선택 색상, 고정 광고 글자 크기 |
| components/preview/ThemePreviewShell.tsx | 같은 경로 | 동일 | 없음 |
| components/preview/previewResourceUtils.ts | 같은 경로 | 기본 체크아웃의 기능 반영 | blob/data URL에서 이름으로 형식 판별, 파일명을 캐시 키에 포함 |
| components/preview/BubbleCanvasPreview.tsx | 없음 | 앱 전용 말풍선 편집 캔버스 | 없음 |
| components/preview/PasscodePreview.test.tsx | 없음 | 잠금화면 편집 동작 검증 | 없음 |
| components/preview/previewResourceUtils.test.ts | 같은 경로 | 기존 리소스 정규화 검증 유지 | blob URL 9-patch 판별 검증 추가 |
| components/preview/AGENTS.md, CLAUDE.md | 없음 | 앱 작업 지침 | 없음 |
| lib/theme/preview/bubbleAssetCache.ts | 같은 경로 | 동일 | 없음 |
| lib/theme/preview/bubbleCanvas.ts | 같은 경로 | 다름: 선택 색 매개변수 및 Pretendard는 선택 토큰과 글꼴 유지 | 고정 선택 색상과 다른 글꼴 |
| lib/theme/preview/bubbleCanvas.test.ts | 같은 경로 | 다름: 기존 geometry와 legacy 필드가 동일하게 렌더되는지 검증 | 해당 테스트 없음 |
| components/project/ProjectPreviewPanel.tsx | src/preview/PhoneMockup.tsx, app/editor/Editor.tsx | 일대일 대응 없음: 앱 프로젝트 상태·슬롯 선택·탭 탐색을 연결 | factory의 섹션 분기와 외부 잠금화면 제어 |
| components/project/PreviewPhoneFrame.tsx | PhoneMockup.tsx, app/jelly.css | 일대일 대응 없음: 앱 폰 프레임과 플랫폼 표시 | factory phone-shell/phone-screen |
| components/project/MobileScaledPreview.tsx | 직접 대응 없음 | 앱 모바일 확대 축소 | 없음 |
| components/project/ProjectPreviewPanel.navigation.test.tsx, ProjectPreviewPanel.frame.test.tsx, __snapshots__/ProjectPreviewPanel.frame.test.tsx.snap | 직접 대응 없음 | 탐색과 폰 프레임 회귀 검증 | 없음 |
| components/project/PreviewPhoneFrame.test.tsx, MobileScaledPreview.test.tsx | 직접 대응 없음 | 프레임과 모바일 확대 축소 검증 | 없음 |
| components/project/ProjectSectionRail.tsx, app/tool-ui.css | app/editor/Editor.tsx, app/globals.css, app/jelly.css | 일대일 대응 없음: 패널 폭·열림 localStorage, Esc·포커스 복귀, 툴팁, 제목·닫기, inert, reduced motion 및 조건부 트리거 | 고정 레일 오른쪽 겹침, 폭 spring, 별도 면과 경계·그림자, 크기 조절 |
| components/project/ProjectSectionRail.drawer.test.tsx | 직접 대응 없음 | 드로어 상호작용 회귀 검증 | 없음 |
| 직접 대응 없음 | src/preview/appPreviewAdapter.ts | 앱은 프로젝트 모델을 직접 해석 | factory job·snapshot을 앱 preview 입력으로 변환 |
| 직접 대응 없음 | src/preview/appPreviewAdapter.test.ts | 없음 | 입력 어댑터 검증 |
| 직접 대응 없음 | src/preview/PhoneMockup.tsx | 앱 래퍼는 위 참조 | 섹션별 렌더러 선택과 폰 셸 |
| 직접 대응 없음 | src/preview/index.ts | 없음 | factory preview 공개 진입점 |
| 직접 대응 없음 | src/preview/themeStructure.ts | 앱 슬롯 모델은 lib/theme | factory 구조 어댑터 |
| 직접 대응 없음 | src/preview/themeStructure.test.ts | 없음 | 구조 검증 |
| 직접 대응 없음 | src/preview/slotContrast.ts | 앱의 대비 경고 구현 별도 | factory 슬롯 대비 검사 |
| 직접 대응 없음 | src/preview/slotContrast.test.ts | 없음 | 대비 검증 |
| 직접 대응 없음 | src/preview/ChatPreview.tsx | 앱의 별도 BubbleCanvasPreview | factory 캔버스 미리보기 |
| 직접 대응 없음 | src/preview/drawChat.ts | 앱의 ChatroomPreview 내 그리기 | factory 캔버스 그리기 |
| 직접 대응 없음 | src/preview/loadBubbleAssets.ts | 앱 bubbleAssetCache | factory 에셋 로더 |
| 직접 대응 없음 | src/preview/messageRoles.ts | 앱 메시지 역할 정의 별도 | factory 메시지 역할 |
| 직접 대응 없음 | src/preview/messageRoles.test.ts | 없음 | 메시지 역할 검증 |
| 직접 대응 없음 | src/preview/defaultMessages.ts | 앱 previewDefaults | factory 기본 메시지 |
| 직접 대응 없음 | src/preview/colorTools.ts | 앱 색상 유틸리티 별도 | factory 색상 도구 |

## C 후속: 이번에 적용하지 않는 테마 해석 차이

- 입력바 배경 알파: 앱은 0.96, factory는 iOS 0.78 / Android 0.86이다. 바꾸면 같은 색 슬롯이라도 뒤 배경과 합성되어 미리보기 색이 달라진다. 현행 유지 또는 플랫폼별 factory 값을 적용해 export와의 일치성을 별도로 검증하는 선택지가 있다.
- 채팅 프로필: factory는 `profile_image_1` 파일명 검색으로 이미지를 찾아 그린다. 앱의 역할/선택 후보 경로와 다른 파일을 표시할 수 있다. 현행 유지 또는 역할 기반 해석을 설계하고 export·미리보기 일치를 검증하는 선택지가 있다.

## 동기화 주의점

factory 원본에도 선택 핸들러와 역할 슬롯이 일부 들어 있으나 고정 색상을 사용한다. 소스 교체 시 `--tt-selection`, 접근성, 앱 뒤로 이동 및 모바일 동작을 보존하고, 앱만의 차이를 어댑터로 분리해 추적한다. factory의 헤더 아이콘 클릭은 슬롯 선택으로 연결되어 있으므로 앱의 뒤로 이동과 충돌한다.

### 이전 ui-session과 기본 체크아웃 차이

- `ui-session` `7b9f50e`와 기본 `56c63cf`의 네 미리보기 렌더러 및 `lib/theme/preview`는 동일하다. 현재 `components/preview/factory/*`는 기본 체크아웃과 일치한다.
- `ui-session` 편집기는 패널을 레일 앞에 두고 편집 영역을 밀며 섹션·슬롯 선택 시 패널을 닫는다. 기본 체크아웃은 레일 오른쪽에 패널을 겹치고 선택 시 패널을 유지한다. 앱은 기본 체크아웃의 겹침 배치를 사용한다.
- 채팅 헤더 뒤로가기의 `onPreviewBack` → tabs 이동은 조사 결과 두 체크아웃 모두에 있다. 앱은 #141에서 도입한 `onBack` 어댑터로 같은 동작을 유지한다. 기본 체크아웃의 blob/data URL 파일명 및 캐시 키 보완은 앱 유틸리티와 테스트에 반영했다.

## 동일 입력 비교와 범위

- 2026-12-02 Playwright 새 컨텍스트에서 앱의 Android 기본 템플릿, 초기 선택, 빈 업로드·색상·말풍선 편집으로 만든 props를 직렬화해 양쪽 임시 화면에 그대로 전달했다. `fp2-base-{1440,1280}-{main,tabs,chatroom,more,passcode,common}.png`는 같은 350×740 렌더 영역의 나란한 캡처다. 공통 리소스와 잠금화면에서는 앱이 편집용 컨트롤을 추가한다.
- `fp2-base-*-*-chat-{top,bottom}.png` 및 `*-{header,input}-zoom.png`는 채팅 양 끝과 계층 확대다. 두 화면 모두 스크롤 높이 1025px, 클라이언트 높이 664px, 끝 위치 361px였으며 z-index는 스크롤 10, 헤더 25, 입력바 30이다. Android 헤더는 스크롤 영역 위에 있고 입력바는 영역 하단 위에서 대화를 덮는다.
- `fp2-base-{1440,1280}-panel-{closed,opening,open,closing}-compare.png`는 각 앱의 실제 패널을 나란히 캡처했다. 앱은 개발용 빈 패널, factory는 저장 작업 패널이므로 내용은 다르다. 두 구현의 폭 spring은 stiffness 380, damping 34, mass 0.9이며 내부 opacity 360ms, transform 520ms와 같은 easing, 닫힘 160ms / -18px이다. 앱 토글 x=87, factory x=68은 열고 닫아도 고정이며 패널 폭은 각각 360px이다.
- 무채색 규칙은 편집기 크롬에 적용하며, 미리보기 콘텐츠 색은 factory 그대로 유지한다. 채팅방의 파란 기본 아바타는 그대로 둔다. factory의 프로필 리소스 탐색은 C 후속으로 유보되어 동일 props에도 factory가 기본 프로필 이미지를 표시하고 앱은 기본 아바타를 표시할 수 있다. 앱의 Pretendard, 입력바 0.96 알파와 선택 링도 의도된 차이다.
