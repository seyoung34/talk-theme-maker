export type AppChannel = "web" | "android-play";
export const appChannelHeader = "x-talktheme-channel";
export function channelFromUserAgent(userAgent: string | null): AppChannel {
  return userAgent?.includes("TalkThemeAndroid/") ? "android-play" : "web";
}
export function channelRequestHeaders(headers: Headers): Headers {
  const clean = new Headers(headers);
  clean.delete(appChannelHeader);
  clean.set(appChannelHeader, channelFromUserAgent(headers.get("user-agent")));
  return clean;
}
/** React가 뜨기 전에 앱 전용 스타일을 켠다. 정적 페이지의 웹 헤더·푸터 깜빡임 방지용이며 보안 판정에는 쓰지 않는다. */
export const appChannelBootScript = `try{if(navigator.userAgent.indexOf("TalkThemeAndroid/")>=0)document.documentElement.dataset.appChannel="android-play"}catch(e){}`;
/** 저장 완료 화면에는 파일 수령 방법을 적지 않는다. 사실 설명은 이용 방법·고객지원에만 둔다(`appThemeFileNotice`). */
export const savedThemeMessage = "내 계정에 테마가 저장되었어요.";
export const appThemeFileNotice = "앱에서 만든 테마는 내 계정에 저장돼요. 카카오톡에 적용하는 테마 파일은 앱에서 받을 수 없고, 같은 계정으로 로그인한 TalkTheme 웹사이트의 마이페이지에서 완료 후 최대 7일 동안 받을 수 있어요.";

export const appSaveProgressSteps = ["저장 준비", "테마 생성", "계정에 보관", "저장 완료"];
export const appSaveNotice = "테마를 생성하고 계정에 저장하고 있어요.";
export const appSaveWaitNotice = "저장이 완료되면 내 템플릿에서 확인할 수 있어요.";
export const appSaveCreditError = "크레딧이 부족해 저장할 수 없어요.";
