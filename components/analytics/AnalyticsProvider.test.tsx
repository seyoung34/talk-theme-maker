import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import AnalyticsProvider, { landingConsentDelayMs, editorConsentDelayMs } from "@/components/analytics/AnalyticsProvider";
import { analyticsConsentStorageKey } from "@/lib/analytics/ga4";

let pathname = "/template";

vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

describe("AnalyticsProvider", () => {
  const gtag = vi.fn();

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_GA_MEASUREMENT_ID", "G-TEST123");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://talktheme.shop");
    (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL("https://talktheme.shop");
    document.cookie = "talktheme_analytics_consent=; Path=/; Max-Age=0";
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.gtag = gtag;
    gtag.mockClear();
    pathname = "/template";
  });

  afterEach(() => {
    cleanup();
    document.getElementById("talktheme-ga4")?.remove();
    vi.useRealTimers();
  });

  it("delays the consent prompt until the landing opening has cleared", async () => {
    pathname = "/";
    vi.useFakeTimers();
    render(createElement(AnalyticsProvider));

    expect(screen.queryByRole("dialog", { name: "분석 쿠키 동의" })).toBeNull();
    await act(async () => vi.advanceTimersByTime(landingConsentDelayMs - 1));
    expect(screen.queryByRole("dialog", { name: "분석 쿠키 동의" })).toBeNull();

    await act(async () => vi.advanceTimersByTime(1));
    expect(screen.getByRole("dialog", { name: "분석 쿠키 동의" })).toBeInTheDocument();
  });

  it("accepts consent and sends the current page view once", async () => {
    render(createElement(AnalyticsProvider));

    fireEvent.click(await screen.findByRole("button", { name: "동의" }));

    await waitFor(() => expect(window.localStorage.getItem(analyticsConsentStorageKey)).toBe("granted"));
    expect(gtag).toHaveBeenCalledWith("consent", "update", { analytics_storage: "granted" });
    expect(gtag).toHaveBeenCalledWith("event", "page_view", expect.objectContaining({ page_path: "/template" }));
    expect(gtag.mock.calls.filter((call) => call[0] === "event" && call[1] === "page_view")).toHaveLength(1);
  });

  it("persists rejection without sending a page view", async () => {
    render(createElement(AnalyticsProvider));

    fireEvent.click(await screen.findByRole("button", { name: "거부" }));

    await waitFor(() => expect(window.localStorage.getItem(analyticsConsentStorageKey)).toBe("denied"));
    expect(gtag).toHaveBeenCalledWith("consent", "update", { analytics_storage: "denied" });
    expect(gtag.mock.calls.some((call) => call[0] === "event")).toBe(false);
  });

  it("lets a returning user revoke analytics consent", async () => {
    window.localStorage.setItem(analyticsConsentStorageKey, "granted");
    render(createElement(AnalyticsProvider));

    fireEvent.click(await screen.findByRole("button", { name: "분석 쿠키 설정" }));
    fireEvent.click(screen.getByRole("button", { name: "분석 쿠키 끄기" }));

    await waitFor(() => expect(window.localStorage.getItem(analyticsConsentStorageKey)).toBe("denied"));
    expect(gtag).toHaveBeenCalledWith("consent", "update", { analytics_storage: "denied" });
  });

  it("lets a returning user grant consent after rejecting it", async () => {
    window.localStorage.setItem(analyticsConsentStorageKey, "denied");
    render(createElement(AnalyticsProvider));

    fireEvent.click(await screen.findByRole("button", { name: "분석 쿠키 설정" }));
    fireEvent.click(screen.getByRole("button", { name: "분석 쿠키 켜기" }));

    await waitFor(() => expect(window.localStorage.getItem(analyticsConsentStorageKey)).toBe("granted"));
    expect(gtag).toHaveBeenCalledWith("consent", "update", { analytics_storage: "granted" });
    expect(gtag).toHaveBeenCalledWith("event", "page_view", expect.objectContaining({ page_path: "/template" }));
  });

  it.each(["granted", "denied"])("hides floating editor settings for saved %s consent", async (savedConsent) => {
    pathname = "/edit";
    window.localStorage.setItem(analyticsConsentStorageKey, savedConsent);
    render(createElement(AnalyticsProvider));
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "분석 쿠키 설정" })).toBeNull();
    expect(screen.queryByRole("dialog", { name: "분석 쿠키 동의" })).toBeNull();
    expect(window.localStorage.getItem(analyticsConsentStorageKey)).toBe(savedConsent);
    if (savedConsent === "granted") {
      expect(gtag).toHaveBeenCalledWith("event", "page_view", expect.objectContaining({ page_path: "/edit" }));
    }
  });

  it.each(["동의", "거부"])("hides editor consent controls after choosing %s", async (choice) => {
    pathname = "/edit";
    vi.useFakeTimers();
    render(createElement(AnalyticsProvider));
    await act(async () => vi.advanceTimersByTime(editorConsentDelayMs));
    fireEvent.click(screen.getByRole("button", { name: choice }));
    expect(screen.queryByRole("dialog", { name: "분석 쿠키 동의" })).toBeNull();
    expect(screen.queryByRole("button", { name: "분석 쿠키 설정" })).toBeNull();
  });

  it("does not interrupt a direct editor visit when consent is undecided", async () => {
    pathname = "/edit";

    vi.useFakeTimers();
    render(createElement(AnalyticsProvider));
    expect(screen.queryByRole("dialog", { name: "분석 쿠키 동의" })).toBeNull();
    expect(document.getElementById("talktheme-ga4")).toBeNull();
    await act(async () => vi.advanceTimersByTime(editorConsentDelayMs));
    expect(screen.getByRole("dialog", { name: "분석 쿠키 동의" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "동의" }));
    expect(document.querySelectorAll("#talktheme-ga4")).toHaveLength(1);
    expect(gtag).toHaveBeenCalledWith("event", "page_view", expect.objectContaining({ page_path: "/edit" }));

  });

  it("does not show analytics consent UI or send events on a preview origin", async () => {
    (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL("https://preview-talktheme.workers.dev/template");
    window.localStorage.setItem(analyticsConsentStorageKey, "granted");

    render(createElement(AnalyticsProvider));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "분석 쿠키 동의" })).toBeNull();
      expect(screen.queryByRole("button", { name: "분석 쿠키 설정" })).toBeNull();
    });
    expect(gtag).not.toHaveBeenCalledWith("event", "page_view", expect.anything());
  });
});
