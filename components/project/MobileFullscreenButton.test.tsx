import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileFullscreenButton, useExitFullscreenOnLeave } from "@/components/project/MobileFullscreenButton";

const ANDROID = "Mozilla/5.0 (Linux; Android 14) Chrome/120.0.0.0 Mobile Safari/537.36";
let fullscreenElement: Element | null = null;

function change(element: Element | null) {
  fullscreenElement = element;
  document.dispatchEvent(new Event("fullscreenchange"));
}

const request = vi.fn(async () => change(document.documentElement));
const exit = vi.fn(async () => change(null));

function setup({ enabled = true, userAgent = ANDROID } = {}) {
  Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: enabled });
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => fullscreenElement });
  Object.defineProperty(document, "exitFullscreen", { configurable: true, value: exit });
  Object.defineProperty(document.documentElement, "requestFullscreen", { configurable: true, value: request });
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(userAgent);
}

beforeEach(() => {
  fullscreenElement = null;
  request.mockClear();
  exit.mockClear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const key of ["fullscreenEnabled", "fullscreenElement", "exitFullscreen"]) Reflect.deleteProperty(document, key);
  Reflect.deleteProperty(document.documentElement, "requestFullscreen");
});

describe("MobileFullscreenButton", () => {
  it("toggles fullscreen and relabels itself", async () => {
    setup();
    render(<MobileFullscreenButton className="size-11" />);

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "전체화면으로 보기" })); });
    expect(request).toHaveBeenCalledTimes(1);

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "전체화면 종료" })); });
    expect(exit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "전체화면으로 보기" })).toBeInTheDocument();
  });

  it("follows fullscreen changes made by the system", () => {
    setup();
    render(<MobileFullscreenButton className="size-11" />);

    act(() => change(document.documentElement));
    expect(screen.getByRole("button", { name: "전체화면 종료" })).toBeInTheDocument();
    act(() => change(null));
    expect(screen.getByRole("button", { name: "전체화면으로 보기" })).toBeInTheDocument();
  });

  it("stays silent when the browser rejects the request", async () => {
    setup();
    request.mockRejectedValueOnce(new TypeError("denied"));
    const error = vi.spyOn(console, "error");
    render(<MobileFullscreenButton className="size-11" />);

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "전체화면으로 보기" })); });
    expect(error).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "전체화면으로 보기" })).toBeInTheDocument();
  });

  it.each([
    ["the API is unavailable", { enabled: false }],
    ["the browser is a desktop one", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36" }],
  ])("renders nothing when %s", (_, options) => {
    setup(options);
    render(<MobileFullscreenButton className="size-11" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("leaves fullscreen when the editor unmounts", () => {
    setup();
    const { unmount } = renderHook(() => useExitFullscreenOnLeave());
    fullscreenElement = document.documentElement;
    unmount();
    expect(exit).toHaveBeenCalledTimes(1);
  });
});
