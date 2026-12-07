import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LandingClient from "./LandingClient";

vi.mock("@/components/layout/SiteHeader", () => ({ default: () => <header /> }));
afterEach(cleanup);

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
});
