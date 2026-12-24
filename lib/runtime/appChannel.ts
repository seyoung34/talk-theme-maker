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
export const savedThemeMessage = "내 계정에 테마가 저장되었어요. 스마트폰 브라우저(talktheme.shop) 마이페이지에서 테마 파일을 내려받아 적용할 수 있어요.";

export const appSaveProgressSteps = ["저장 준비", "테마 생성", "계정에 보관", "저장 완료"];
export const appSaveNotice = "테마를 생성하고 계정에 저장하고 있어요.";
export const appSaveWaitNotice = "저장이 완료되면 마이페이지에서 확인할 수 있어요.";
export const appSaveCreditError = "크레딧이 부족해 저장할 수 없어요. Google Play 인앱결제를 준비 중이에요.";
