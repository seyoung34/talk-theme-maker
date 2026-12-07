import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import LandingClient from "./LandingClient";

vi.mock("@/components/layout/SiteHeader", () => ({ default: () => <header /> }));
vi.mock("@/lib/analytics/ga4", () => ({ trackAnalyticsEvent: vi.fn() }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); window.history.replaceState({}, "", "/"); });

describe("landing interactions", () => {
  it.each([
    ["직접 에디터 열기", "/edit"],
    ["무료로 가입하고 크레딧 1개 받기", "/login"],
    ["가격 보기", "/credits"],
  ])("preserves UTM parameters from %s", (label, destination) => {
    window.history.replaceState({}, "", "/?utm_source=search&utm_medium=cpc&other=ignored");
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    render(<LandingClient />);
    fireEvent.click(screen.getByRole("link", { name: label }));
    expect(assign).toHaveBeenCalledWith(`${destination}?utm_source=search&utm_medium=cpc`);
    if (destination === "/login") expect(trackAnalyticsEvent).toHaveBeenCalledWith("landing_signup_cta_clicked", { destination: "login" });
  });
  it("tracks the primary CTA", () => {
    render(<LandingClient />);
    fireEvent.click(screen.getAllByRole("link", { name: /무료로 시작하기/ })[0]);
    expect(trackAnalyticsEvent).toHaveBeenCalledWith("landing_primary_cta_clicked", { viewport_group: "desktop", destination: "template" });
  });
});
