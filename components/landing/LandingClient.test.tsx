import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import LandingClient from "./LandingClient";

vi.mock("@/components/layout/SiteHeader", () => ({ default: () => <header /> }));
vi.mock("@/lib/analytics/ga4", () => ({ trackAnalyticsEvent: vi.fn() }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); window.history.replaceState({}, "", "/"); });

describe("landing interactions", () => {
  it.each([
    ["직접 에디터 열기", "/edit?utm_source=search&utm_medium=cpc"],
    ["무료로 가입하고 크레딧 1개 받기", "/login?returnTo=%2F&utm_source=search&utm_medium=cpc"],
    ["가격 보기", "/credits?utm_source=search&utm_medium=cpc"],
  ])("preserves UTM parameters from %s", (label, destination) => {
    window.history.replaceState({}, "", "/?utm_source=search&utm_medium=cpc&other=ignored");
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    render(<LandingClient />);
    fireEvent.click(screen.getByRole("link", { name: label }));
    expect(assign).toHaveBeenCalledWith(destination);
    if (destination.startsWith("/login?")) expect(trackAnalyticsEvent).toHaveBeenCalledWith("landing_signup_cta_clicked", { destination: "login" });
  });
  it("shows a fixed title that does not rotate", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<LandingClient />);
      const h1 = screen.getByRole("heading", { level: 1 });
      expect(h1.textContent).toBe("내 사진으로 만드는 카톡 테마");
      act(() => { vi.advanceTimersByTime(10_000); });
      expect(h1.textContent).toBe("내 사진으로 만드는 카톡 테마");
      expect(screen.getByTestId("hero-mockup")).toBeTruthy();
      expect(container.querySelector('[data-testid="hero-opening"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
  it("mentions AI editable targets and dark theme without the removed paper copy", () => {
    const { container } = render(<LandingClient />);
    const text = container.textContent ?? "";
    expect(text).toContain("캐릭터·상대·배경·탭 아이콘·프로필·잠금화면");
    expect(text).toContain("다크 테마");
    expect(text).not.toContain("포근한 색종이");
    expect(text).not.toContain("2회 무료");
    expect(text).not.toContain("부분 수정");
    expect(text).not.toContain("AI로 수정");
  });
  it("keeps 44px touch targets for the editor link and FAQ rows", () => {
    const { container } = render(<LandingClient />);
    expect(screen.getByRole("link", { name: "직접 에디터 열기" }).className).toContain("min-h-[44px]");
    const summaries = container.querySelectorAll("summary");
    expect(summaries.length).toBeGreaterThanOrEqual(3);
    summaries.forEach((s) => expect(s.className).toContain("min-h-[44px]"));
  });
  it("tracks the primary CTA", () => {
    render(<LandingClient />);
    fireEvent.click(screen.getAllByRole("link", { name: /무료로 시작하기/ })[0]);
    expect(trackAnalyticsEvent).toHaveBeenCalledWith("landing_primary_cta_clicked", { viewport_group: "desktop", destination: "template" });
  });
});
