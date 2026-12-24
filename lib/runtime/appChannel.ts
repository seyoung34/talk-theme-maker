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
