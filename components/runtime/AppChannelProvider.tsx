"use client";
import { createContext, useContext, useEffect, useState } from "react";
import type { AppChannel } from "@/lib/runtime/appChannel";
import { isAndroidPlayRuntime, registerNativeBackButton, subscribeAppUrlOpen } from "@/lib/runtime/nativeBridge";

const AppChannelContext = createContext<AppChannel>("web");
export function AppChannelProvider({ initialChannel, children }: { initialChannel: AppChannel; children: React.ReactNode }) {
  const [channel, setChannel] = useState(initialChannel);
  useEffect(() => { if (isAndroidPlayRuntime()) setChannel("android-play"); }, []);
  useEffect(() => registerNativeBackButton(), []);
  useEffect(() => subscribeAppUrlOpen((path) => window.location.replace(path)), []);
  return <AppChannelContext.Provider value={channel}>{children}</AppChannelContext.Provider>;
}
export function useAppChannel() {
  const channel = useContext(AppChannelContext);
  const isAndroidPlayApp = channel === "android-play";
  return { channel, isAndroidPlayApp, allowExternalBilling: !isAndroidPlayApp, allowApkDownload: !isAndroidPlayApp };
}
