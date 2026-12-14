/**
 * 드래그 중 시트의 실시간 높이를 `MobileEditSheet`가 프리뷰 영역 요소에 직접 쓰는 CSS 변수.
 * 루트 React state를 거치지 않으므로 드래그 프레임마다 편집기 전체가 다시 그려지지 않는다.
 * (컴포넌트 밖 모듈이라 `MobileEditSheet`를 mock하는 테스트에서도 그대로 읽힌다.)
 */
export const mobileSheetLiveVar = "--tt-mobile-sheet-live";
