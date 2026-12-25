import { channelFromUserAgent, type AppChannel } from "./appChannel";
import { dismissTopLayer } from "./appBack";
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
        SplashScreen?: { hide?(): Promise<void> };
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
  // 열린 창 → 편집 시트 → (탭 화면이면) 템플릿 탭 → 이전 화면 → 앱 내리기. 앞의 셋은 `appBack`에 등록된 것이 맡는다.
  const listener = Promise.resolve(app.addListener("backButton", ({ canGoBack }) => {
    if (dismissTopLayer()) return;
    if (["/", "/template"].includes(window.location.pathname)) void app.minimizeApp().catch(() => {});
    else if (canGoBack) window.history.back();
    else window.location.replace("/template");
  }));
  void listener.catch(() => {});
  return () => { void listener.then((handle) => handle.remove()).catch(() => {}); };
}
/** 첫 화면이 준비됐음을 네이티브에 알린다. 웹·구버전 앱처럼 플러그인이 없거나 이미 숨겨졌으면 아무 일도 없다. */
export function hideNativeSplash(): void {
  if (!isNativeApp()) return;
  try {
    void Promise.resolve(window.Capacitor?.Plugins?.SplashScreen?.hide?.()).catch(() => {});
  } catch {
    // 스플래시는 시간이 지나면 스스로 걷힌다.
  }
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
  const configured = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!configured || target.origin !== new URL(configured).origin ||
      !hasAuthBrowser() || target.protocol !== "https:" || target.username || target.password) {
    throw new Error("Invalid OAuth browser request");
  }
  const browser = window.Capacitor!.Plugins!.Browser!;
  // Android may resume from the launcher without ever firing browserFinished.
  await browser.open({ url });
}

export async function closeAuthBrowser() {
  try {
    if (isNativeApp()) await window.Capacitor?.Plugins?.Browser?.close?.();
  } catch {
    // Android may already have dismissed the tab.
  }
}

const linkHistoryKey = "tt:app-links";
const linkLifetime = 10 * 60 * 1000;

function alreadyHandled(digest: string, now: number) {
  try {
    const history: Record<string, number> = JSON.parse(localStorage.getItem(linkHistoryKey) ?? "{}");
    if (history[digest] > now) return true;
    const recent = Object.entries(history).filter(([, expires]) => expires > now).slice(-31);
    localStorage.setItem(linkHistoryKey, JSON.stringify({
      ...Object.fromEntries(recent), [digest]: now + linkLifetime,
    }));
  } catch {
    // Storage may be unavailable. In-memory deduplication still covers warm links.
  }
  return false;
}

export function subscribeAppUrlOpen(navigate: (path: string) => void) {
  const app = isNativeApp() ? window.Capacitor?.Plugins?.App : undefined;
  if (!app) return () => {};
  let disposed = false;
  const seen = new Map<string, number>();
  async function receive({ url }: { url: string }) {
    if (disposed || !url.startsWith(authReturn + "?")) return;
    const query = new URL(url).searchParams;
    const code = query.get("code");
    const nonce = query.get("nonce");
    const failed = query.has("error") || query.has("error_code");
    if (!failed && (!code || !nonce)) return;
    const key = code || url;
    // Launch intents survive a full WebView navigation. Persist only their digest.
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    if (disposed) return;
    const marker = Array.from(new Uint8Array(digest)).join("-");
    const now = Date.now();
    if ((seen.get(marker) ?? 0) > now || alreadyHandled(marker, now)) return;
    seen.set(marker, now + linkLifetime);
    // Android singleTask already resumes the app. Closing here can reopen the old URL.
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
