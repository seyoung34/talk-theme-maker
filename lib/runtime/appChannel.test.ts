import { expect, it } from "vitest";
import { channelFromUserAgent, channelRequestHeaders } from "./appChannel";
it("recognizes only the native UA token", () => {
  expect(channelFromUserAgent("Mozilla Android TalkThemeAndroid/1")).toBe("android-play");
  expect(channelFromUserAgent("Mozilla Android")).toBe("web");
  expect(channelFromUserAgent(null)).toBe("web");
});
it("replaces injected channel headers using the UA", () => {
  const headers = new Headers({ "x-talktheme-channel": "android-play", "user-agent": "Browser" });
  expect(channelRequestHeaders(headers).get("x-talktheme-channel")).toBe("web");
  headers.set("x-talktheme-channel", "web");
  headers.set("user-agent", "TalkThemeAndroid/1");
  expect(channelRequestHeaders(headers).get("x-talktheme-channel")).toBe("android-play");
});
