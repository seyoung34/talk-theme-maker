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
        Browser?: {
          open(options: { url: string }): Promise<void>;
          close?(): Promise<void>;
          addListener?(event: "browserFinished", callback: () => void): { remove(): Promise<void> } | Promise<{ remove(): Promise<void> }>;
        };
        App?: {
          getLaunchUrl?(): Promise<{ url: string } | undefined>;
          addListener(event: "appUrlOpen", callback: (event: { url: string }) => void): { remove(): Promise<void> } | Promise<{ remove(): Promise<void> }>;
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

export const authReturn = "https://talktheme.shop/mobile/auth/return";

export function hasAuthBrowser() {
  return isNativeApp() && typeof window.Capacitor?.Plugins?.Browser?.open === "function";
}

export async function openAuthBrowser(url: string) {
  const target = new URL(url);
  if (!hasAuthBrowser() || target.protocol !== "https:" || target.username || target.password) {
    throw new Error("Invalid OAuth browser request");
  }
  const browser = window.Capacitor!.Plugins!.Browser!;
  let finished!: () => void;
  const dismissed = new Promise<void>((resolve) => { finished = resolve; });
  const listener = await Promise.resolve(browser.addListener?.("browserFinished", finished));
  try {
    await browser.open({ url });
    // Keep the submit guard active until cancellation or WebView navigation.
    if (listener) await dismissed;
  } finally {
    if (listener) await listener.remove();
  }
}

export async function closeAuthBrowser() {
  try {
    if (isNativeApp()) await window.Capacitor?.Plugins?.Browser?.close?.();
  } catch {
    // Android may already have dismissed the tab.
  }
}

export function subscribeAppUrlOpen(navigate: (path: string) => void) {
  const app = isNativeApp() ? window.Capacitor?.Plugins?.App : undefined;
  if (!app) return () => {};
  let disposed = false;
  const seen = new Set<string>();
  async function receive({ url }: { url: string }) {
    if (disposed || !url.startsWith(authReturn + "?")) return;
    const query = new URL(url).searchParams;
    const code = query.get("code");
    const nonce = query.get("nonce");
    const failed = query.has("error") || query.has("error_code");
    if (!failed && (!code || !nonce)) return;
    const key = code || url;
    if (seen.has(key)) return;
    seen.add(key);
    // Launch intents survive a full WebView navigation. Persist only their digest.
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    if (disposed) return;
    const marker = "tt:app-link:" + Array.from(new Uint8Array(digest)).join("-");
    if (sessionStorage.getItem(marker)) return;
    sessionStorage.setItem(marker, "1");
    void closeAuthBrowser();
    if (failed || !code || !nonce) {
      navigate("/login?error=kakao&authError=" + encodeURIComponent("카카오 로그인을 다시 시도해 주세요."));
    } else {
      navigate("/auth/mobile-complete?" + new URLSearchParams({ code, nonce }));
    }
  }
  const listener = Promise.resolve(app.addListener("appUrlOpen", receive));
  void listener.catch(() => {});
  void app.getLaunchUrl?.().then((event) => event && receive(event)).catch(() => {});
  return () => {
    disposed = true;
    void listener.then((handle) => handle.remove()).catch(() => {});
  };
}
