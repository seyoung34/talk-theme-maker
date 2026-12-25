// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { openAuthBrowser, closeAuthBrowser, subscribeAppUrlOpen, authReturn, isNativeApp, registerNativeBackButton, shareNative } from "./nativeBridge";

afterEach(() => {
  delete window.Capacitor;
  localStorage.clear();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
describe("native bridge", () => {
  it("requires an actual Android runtime", () => {
    expect(isNativeApp()).toBe(false);
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" };
    expect(isNativeApp()).toBe(true);
  });
  it("shares through the native plugin and handles cancellation", async () => {
    const share = vi.fn().mockResolvedValue({});
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { Share: { share } } };
    expect(await shareNative({ title: "Theme" })).toEqual({ supported: true, completed: true });
    expect(share).toHaveBeenCalledWith({ title: "Theme" });
    share.mockRejectedValue(new Error("cancelled"));
    expect(await shareNative({ title: "Theme" })).toEqual({ supported: true, completed: false });
  });
  it("minimizes at root and removes the listener on disposal", async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    const minimizeApp = vi.fn().mockResolvedValue(undefined);
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { App: {
      minimizeApp,
      // The injected Android bridge returns a synchronous handle, unlike the SDK wrapper.
      addListener: vi.fn((_event, handler) => { handler({ canGoBack: false }); return { remove }; }),
    } } };
    const dispose = registerNativeBackButton();
    expect(minimizeApp).toHaveBeenCalledOnce();
    dispose();
    await Promise.resolve();
    expect(remove).toHaveBeenCalled();
  });
});

it("opens only the configured HTTPS origin and tolerates a failed close", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.com/");
  const open = vi.fn();
  const close = vi.fn().mockRejectedValue(new Error());
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { Browser: { open, close } } };
  await expect(openAuthBrowser("intent://bad")).rejects.toThrow();
  for (const target of ["https://example.com.evil.com", "https://example.com:1234", "http://example.com", "https://user@example.com"]) {
    await expect(openAuthBrowser(target)).rejects.toThrow();
  }
  await openAuthBrowser("https://example.com");
  expect(open).toHaveBeenCalledExactlyOnceWith({ url: "https://example.com" });
  await closeAuthBrowser();
  expect(close).toHaveBeenCalledOnce();
});

it("deduplicates launch and warm links and removes synchronous handles", async () => {
  const navigate = vi.fn();
  const remove = vi.fn();
  const close = vi.fn();
  const event = { url: authReturn + "?code=test&nonce=abc" };
  const addListener = vi.fn().mockReturnValue({ remove });
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { App: {
    addListener, minimizeApp: vi.fn(), getLaunchUrl: async () => event,
  }, Browser: { open: vi.fn(), close } } };
  const dispose = subscribeAppUrlOpen(navigate);
  const receive = addListener.mock.calls[0][1];
  await receive(event);
  await receive({ url: "https://evil.com/?code=bad&nonce=x" });
  expect(navigate).toHaveBeenCalledExactlyOnceWith("/auth/mobile-complete?code=test&nonce=abc");
  await receive({ url: authReturn + "?error=secret" });
  expect(close).not.toHaveBeenCalled();
  expect(navigate.mock.lastCall?.[0]).toMatch(/^\/login\?error=kakao/);
  dispose();
  await Promise.resolve();
  expect(remove).toHaveBeenCalledOnce();
});

it("suppresses a launch after WebView recreation until its digest expires", async () => {
  const navigate = vi.fn();
  const addListener = vi.fn().mockReturnValue({ remove: vi.fn() });
  const event = { url: authReturn + "?code=private-code&nonce=private-nonce" };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { App: {
    addListener, minimizeApp: vi.fn(),
  } } };
  const now = vi.spyOn(Date, "now").mockReturnValue(1000);
  const dispose = subscribeAppUrlOpen(navigate);
  await addListener.mock.calls[0][1](event);
  dispose();
  sessionStorage.clear();
  expect(localStorage.getItem("tt:app-links")).not.toContain("private");
  const cleanup = subscribeAppUrlOpen(navigate);
  const receive = addListener.mock.calls[1][1];
  await receive(event);
  expect(navigate).toHaveBeenCalledOnce();
  now.mockReturnValue(1000 + 601000);
  await receive(event);
  expect(navigate).toHaveBeenCalledTimes(2);
  cleanup();
});
