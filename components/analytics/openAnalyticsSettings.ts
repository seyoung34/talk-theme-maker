/** 앱에는 화면에 떠 있는 쿠키 버튼이 없다. 마이의 설정 줄이 이 이벤트로 `AnalyticsProvider`의 설정을 연다. */
export const openAnalyticsSettingsEvent = "tt:open-analytics-settings";

export function openAnalyticsSettings() {
  window.dispatchEvent(new Event(openAnalyticsSettingsEvent));
}
