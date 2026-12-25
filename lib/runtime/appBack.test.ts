// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { dismissTopLayer, pushBackHandler } from "./appBack";
import { hideNativeSplash, registerNativeBackButton } from "./nativeBridge";

afterEach(() => {
  delete window.Capacitor;
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

function pressBack(canGoBack: boolean) {
  const minimizeApp = vi.fn().mockResolvedValue(undefined);
  const addListener = vi.fn().mockReturnValue({ remove: vi.fn() });
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { App: { addListener, minimizeApp } } };
  registerNativeBackButton();
  addListener.mock.calls[0][1]({ canGoBack });
  return minimizeApp;
}

describe("app back order", () => {
  it("closes an open dialog before a registered sheet, and the newest handler first", () => {
    const first = vi.fn();
    const second = vi.fn();
    const removeFirst = pushBackHandler(first);
    const removeSecond = pushBackHandler(second);
    document.body.innerHTML = '<div role="dialog" data-state="open"></div>';
    const onDocument = vi.fn();
    const onWindow = vi.fn();
    document.addEventListener("keydown", onDocument, { once: true });
    window.addEventListener("keydown", onWindow);
    expect(dismissTopLayer()).toBe(true);
    window.removeEventListener("keydown", onWindow);
    expect(onDocument.mock.calls[0][0].key).toBe("Escape");
    expect(onWindow).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    document.body.innerHTML = "";
    dismissTopLayer();
    expect(second).toHaveBeenCalledOnce();
    removeSecond();
    dismissTopLayer();
    expect(first).toHaveBeenCalledOnce();
    removeFirst();
    expect(dismissTopLayer()).toBe(false);
  });
  it("goes back in history inside the app and minimizes on the template tab", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    window.history.replaceState(null, "", "/edit");
    expect(pressBack(true)).not.toHaveBeenCalled();
    expect(back).toHaveBeenCalledOnce();
    window.history.replaceState(null, "", "/template");
    expect(pressBack(true)).toHaveBeenCalledOnce();
    expect(back).toHaveBeenCalledOnce();
  });
  it("handles an open step instead of leaving the screen", () => {
    const close = vi.fn();
    const remove = pushBackHandler(close);
    window.history.replaceState(null, "", "/template");
    expect(pressBack(true)).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
    remove();
  });
});

it("hides the splash only when the native plugin exists", async () => {
  expect(() => hideNativeSplash()).not.toThrow();
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: {} };
  expect(() => hideNativeSplash()).not.toThrow();
  const hide = vi.fn().mockRejectedValue(new Error("already hidden"));
  window.Capacitor.Plugins = { SplashScreen: { hide } };
  hideNativeSplash();
  await Promise.resolve();
  expect(hide).toHaveBeenCalledOnce();
});
