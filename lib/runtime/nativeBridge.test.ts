import { afterEach, describe, expect, it, vi } from "vitest";
import { isNativeApp, registerNativeBackButton, shareNative } from "./nativeBridge";

afterEach(() => { delete window.Capacitor; vi.restoreAllMocks(); });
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
