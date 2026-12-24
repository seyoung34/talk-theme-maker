import { channelFromUserAgent, type AppChannel } from "./appChannel";
type NativeResult = { supported: false } | { supported: true; completed: boolean };
export interface NativeBridge {
  shareNative(input: { title: string; text?: string; url?: string }): Promise<NativeResult>;
  requestRewardedAd(input: { placement: string }): Promise<NativeResult>;
  purchaseCreditPack(input: { productId: string }): Promise<NativeResult>;
}
declare global {
  interface Window {
    Capacitor?: {
      isNativePlatform?: () => boolean; getPlatform?: () => string;
      Plugins?: {
        Share?: { share(input: { title: string; text?: string; url?: string }): Promise<unknown> };
        App?: {
          addListener(event: "backButton", callback: (event: { canGoBack: boolean }) => void): { remove(): Promise<void> } | Promise<{ remove(): Promise<void> }>;
          minimizeApp(): Promise<void>;
        };
      };
    };
  }
}
export function isNativeApp(): boolean {
  return typeof window !== "undefined" && window.Capacitor?.isNativePlatform?.() === true && window.Capacitor?.getPlatform?.() === "android";
}
export const shareNative: NativeBridge["shareNative"] = async (input) => {
  const share = isNativeApp() ? window.Capacitor?.Plugins?.Share : undefined;
  try {
    if (share) await share.share(input);
    else if (typeof navigator !== "undefined" && navigator.share) await navigator.share(input);
    else return { supported: false };
    return { supported: true, completed: true };
  } catch {
    return { supported: true, completed: false };
  }
};

export function registerNativeBackButton(): () => void {
  const app = isNativeApp() ? window.Capacitor?.Plugins?.App : undefined;
  if (!app) return () => {};
  const listener = Promise.resolve(app.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack && !["/", "/template"].includes(window.location.pathname)) window.history.back();
    else void app.minimizeApp().catch(() => {});
  }));
  void listener.catch(() => {});
  return () => { void listener.then((handle) => handle.remove()).catch(() => {}); };
}
export const requestRewardedAd: NativeBridge["requestRewardedAd"] = async () => ({ supported: false });
export const purchaseCreditPack: NativeBridge["purchaseCreditPack"] = async () => ({ supported: false });

export function isAndroidPlayRuntime(channel: AppChannel = "web"): boolean {
  return channel === "android-play" || isNativeApp() || (typeof navigator !== "undefined" && channelFromUserAgent(navigator.userAgent) === "android-play");
}
