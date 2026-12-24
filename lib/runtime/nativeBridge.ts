import { channelFromUserAgent, type AppChannel } from "./appChannel";
type NativeResult = { supported: false } | { supported: true; completed: boolean };
export interface NativeBridge {
  shareNative(input: { title: string; text?: string; url?: string }): Promise<NativeResult>;
  requestRewardedAd(input: { placement: string }): Promise<NativeResult>;
  purchaseCreditPack(input: { productId: string }): Promise<NativeResult>;
}
declare global {
  interface Window {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  }
}
export function isNativeApp(): boolean {
  return typeof window !== "undefined" && window.Capacitor?.isNativePlatform?.() === true && window.Capacitor?.getPlatform?.() === "android";
}
// Capability calls stay unsupported until an authenticated native implementation is wired.
export const shareNative: NativeBridge["shareNative"] = async () => ({ supported: false });
export const requestRewardedAd: NativeBridge["requestRewardedAd"] = async () => ({ supported: false });
export const purchaseCreditPack: NativeBridge["purchaseCreditPack"] = async () => ({ supported: false });

export function isAndroidPlayRuntime(channel: AppChannel = "web"): boolean {
  return channel === "android-play" || isNativeApp() || (typeof navigator !== "undefined" && channelFromUserAgent(navigator.userAgent) === "android-play");
}
