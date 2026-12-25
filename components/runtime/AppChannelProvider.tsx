"use client";
import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";
import type { AppChannel } from "@/lib/runtime/appChannel";
import { hideNativeSplash, isAndroidPlayRuntime, registerNativeBackButton, subscribeAppUrlOpen } from "@/lib/runtime/nativeBridge";

const AppChannelContext = createContext<AppChannel>("web");
export function AppChannelProvider({ initialChannel, children }: { initialChannel: AppChannel; children: React.ReactNode }) {
  const [channel, setChannel] = useState(initialChannel);
  useEffect(() => { if (isAndroidPlayRuntime()) setChannel("android-play"); }, []);
  useLayoutEffect(() => { if (channel === "android-play") document.documentElement.dataset.appChannel = channel; }, [channel]);
  // rAF 안에서 부르지 않는다. 스플래시가 그리기를 막는 동안 실행되지 않을 수 있다.
  useEffect(() => hideNativeSplash(), []);
  useEffect(() => registerNativeBackButton(), []);
  useEffect(() => {
    if (channel !== "android-play") return;
    // 미리보기를 길게 눌러도 이미지 메뉴나 선택이 뜨지 않게 한다. 글과 입력창은 그대로 둔다.
    const suppress = (event: Event) => { if (event.target instanceof Element && event.target.closest("img, canvas, [data-preview-frame]") && !event.target.closest("input, textarea")) event.preventDefault(); };
    document.addEventListener("contextmenu", suppress);
    return () => document.removeEventListener("contextmenu", suppress);
  }, [channel]);
  useEffect(() => subscribeAppUrlOpen((path) => window.location.replace(path)), []);
  return <AppChannelContext.Provider value={channel}>{children}</AppChannelContext.Provider>;
}
export function useAppChannel() {
  const channel = useContext(AppChannelContext);
  const isAndroidPlayApp = channel === "android-play";
  return { channel, isAndroidPlayApp, allowExternalBilling: !isAndroidPlayApp, allowApkDownload: !isAndroidPlayApp };
}
