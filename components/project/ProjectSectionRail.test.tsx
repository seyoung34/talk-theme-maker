import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectSectionRail } from "@/components/project/ProjectSectionRail";

describe("ProjectSectionRail openRequest", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("ignores initial 0/undefined openRequest and opens drawer when openRequest increments", () => {
    const onDrawerOpenChange = vi.fn();
    const { rerender } = render(
      <ProjectSectionRail
        activeSection="main"
        slots={[]}
        onSelectSection={vi.fn()}
        drawerContent={<div>AI Panel</div>}
        onDrawerOpenChange={onDrawerOpenChange}
        openRequest={0}
      />,
    );

    expect(screen.getByRole("button", { name: "사이드 패널 열기" })).toHaveAttribute("aria-expanded", "false");

    rerender(
      <ProjectSectionRail
        activeSection="main"
        slots={[]}
        onSelectSection={vi.fn()}
        drawerContent={<div>AI Panel</div>}
        onDrawerOpenChange={onDrawerOpenChange}
        openRequest={1}
      />,
    );

    expect(screen.getByRole("button", { name: "사이드 패널 닫기" })).toHaveAttribute("aria-expanded", "true");
    expect(onDrawerOpenChange).toHaveBeenLastCalledWith(true);
  });
});
