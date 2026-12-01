import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectSectionRail } from "./ProjectSectionRail";

describe("section rail side panel", () => {
  beforeEach(() => localStorage.clear());
  const props = { activeSection: "main" as const, slots: [], onSelectSection: vi.fn() };

  it("does not show a panel or toggle without content", () => {
    const { container } = render(<ProjectSectionRail {...props} />);
    expect(screen.queryByLabelText(/사이드 패널/)).toBeNull();
    expect(container).toMatchSnapshot();
  });

  it("opens, resizes, persists, and closes the panel", () => {
    render(<ProjectSectionRail {...props} drawerContent={<p>임시 내용</p>} />);
    const toggle = screen.getByRole("button", { name: "사이드 패널 열기" });
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const handle = screen.getByRole("separator", { name: "사이드 패널 너비" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle.getAttribute("aria-valuenow")).toBe("290");
    expect(JSON.parse(localStorage.getItem("tt-side-panel")!)).toEqual({ width: 290, open: true });
    fireEvent.click(toggle);
    expect(document.getElementById("project-side-panel")?.hasAttribute("inert")).toBe(true);
  });
});
