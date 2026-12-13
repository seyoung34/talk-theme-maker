import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectSectionRail } from "@/components/project/ProjectSectionRail";
import { isLocalReviewEnabled, shouldShowLocalReview } from "@/components/project/localReview";
import { getThemeSlots } from "@/lib/theme/templates";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("ProjectSectionRail localReview", () => {
  const slots = getThemeSlots("android");

  it("requires an administrator session in development", () => {
    expect(shouldShowLocalReview(false, "development")).toBe(false);
    expect(shouldShowLocalReview(true, "development")).toBe(true);
    expect(shouldShowLocalReview(true, "production")).toBe(false);
  });

  it("renders the review button after common resources when localReview prop is provided", () => {
    const onSelect = vi.fn();
    render(
      <ProjectSectionRail
        activeSection="main"
        slots={slots}
        onSelectSection={vi.fn()}
        localReview={{ active: false, onSelect }}
      />,
    );

    const nav = screen.getByRole("navigation", { name: "화면 선택" });
    const buttons = Array.from(nav.querySelectorAll("button"));
    const lastButton = buttons[buttons.length - 1];
    expect(lastButton?.textContent).toContain("검토");
    expect(lastButton?.textContent).toContain("LOCAL");
    expect(buttons[buttons.length - 2]?.textContent).toContain("공통 리소스");

    fireEvent.click(screen.getByRole("button", { name: "검토" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("switches aria-current and indicator to review when localReview.active is true", () => {
    render(
      <ProjectSectionRail
        activeSection="main"
        slots={slots}
        onSelectSection={vi.fn()}
        localReview={{ active: true, onSelect: vi.fn() }}
      />,
    );

    const reviewButton = screen.getByRole("button", { name: "검토" });
    const mainButton = screen.getByRole("button", { name: "친구·메인" });
    expect(reviewButton.getAttribute("aria-current")).toBe("page");
    expect(reviewButton.hasAttribute("data-indicator-active")).toBe(true);
    expect(mainButton.hasAttribute("aria-current")).toBe(false);
    expect(mainButton.hasAttribute("data-indicator-active")).toBe(false);
  });

  it("does not render the review button when localReview prop is omitted or NODE_ENV is production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const enabled = isLocalReviewEnabled();
    expect(enabled).toBe(false);

    render(
      <ProjectSectionRail
        activeSection="main"
        slots={slots}
        onSelectSection={vi.fn()}
        localReview={enabled ? { active: false, onSelect: vi.fn() } : undefined}
      />,
    );

    expect(screen.queryByRole("button", { name: "검토" })).toBeNull();
  });
});
