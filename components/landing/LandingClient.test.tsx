import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import LandingClient from "./LandingClient";

vi.mock("@/components/layout/SiteHeader", () => ({ default: () => <header /> }));
vi.mock("@/lib/analytics/ga4", () => ({ trackAnalyticsEvent: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/");
});

describe("landing interactions", () => {
  it("changes the preview when a style is selected", () => {
    render(<LandingClient />);
    fireEvent.click(screen.getByRole("button", { name: "픽셀 아트" }));
    expect(screen.getByTestId("hero-mockup").getAttribute("aria-label")).toContain("픽셀 아트");
    expect(screen.getByRole("button", { name: "픽셀 아트" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("opens the FAQ and changes platform", () => {
    render(<LandingClient />);
    const question = screen.getByText("무료 내보내기는 언제 초기화되나요?");
    fireEvent.click(question);
    expect(question.closest("details")?.open).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Android" }));
    expect(screen.getByText(".apk · 9패치")).toBeTruthy();
  });

  it("exposes the creation, editor, signup and credit destinations", () => {
    render(<LandingClient />);
    expect(screen.getByRole("link", { name: /AI로 테마 만들기/ }).getAttribute("href")).toBe("/template");
    expect(screen.getByRole("link", { name: "직접 에디터 열기" }).getAttribute("href")).toBe("/edit");
    expect(screen.getByRole("link", { name: "무료로 가입하기" }).getAttribute("href")).toBe("/login");
    expect(screen.getByRole("link", { name: "크레딧 보기" }).getAttribute("href")).toBe("/credits");
  });

  it.each([
    ["AI로 테마 만들기 →", "/template"],
    ["직접 에디터 열기", "/edit"],
    ["무료로 가입하기", "/login"],
    ["크레딧 보기", "/credits"],
  ])("preserves UTM parameters when navigating from %s", (label, destination) => {
    window.history.replaceState({}, "", "/?utm_source=search&utm_medium=cpc&utm_campaign=launch&utm_content=hero&utm_term=theme&other=ignored");
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    render(<LandingClient />);
    fireEvent.click(screen.getByRole("link", { name: label }));
    expect(assign).toHaveBeenCalledWith(`${destination}?utm_source=search&utm_medium=cpc&utm_campaign=launch&utm_content=hero&utm_term=theme`);
    if (destination === "/template") {
      expect(trackAnalyticsEvent).toHaveBeenCalledWith("landing_primary_cta_clicked", { viewport_group: window.innerWidth >= 1024 ? "desktop" : "mobile", destination: "template" });
    }
    if (destination === "/login") {
      expect(trackAnalyticsEvent).toHaveBeenCalledWith("landing_signup_cta_clicked", { destination: "login" });
    }
  });
});
