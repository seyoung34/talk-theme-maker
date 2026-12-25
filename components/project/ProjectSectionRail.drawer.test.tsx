import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectSectionRail } from "./ProjectSectionRail";
import { getThemeSlots } from "@/lib/theme/templates";
import { readFileSync } from "node:fs";

describe("section rail side panel", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);
  const props = { activeSection: "main" as const, slots: [], onSelectSection: vi.fn() };

  it("uses the shared editor choice state for active and inactive sections", () => {
    render(<ProjectSectionRail {...props} slots={getThemeSlots("android")} />);
    const active = screen.getByRole("button", { name: "친구·메인" });
    const inactive = screen.getByRole("button", { name: "채팅방" });
    expect(active.className).toContain("tt-editor-choice");
    expect(inactive.className).toContain("tt-editor-choice");
    expect(active.getAttribute("aria-current")).toBe("page");
    expect(inactive.hasAttribute("aria-current")).toBe(false);
  });

  it("closes on Escape from the trigger and keeps toggle fixed in the rail", () => {
    render(<ProjectSectionRail {...props} drawerContent={<button>패널 작업</button>} />);
    const toggle = screen.getByRole("button", { name: "사이드 패널 열기" });
    fireEvent.click(toggle);
    expect(screen.queryByRole("heading", { name: "AI 요청·에셋" })).toBeNull();
    expect(toggle.getAttribute("aria-label")).toBe("사이드 패널 닫기");
    expect(toggle.style.left).toBe("");
    expect(toggle.className).toContain("size-9");
    toggle.focus();
    fireEvent.keyDown(toggle, { key: "Escape" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.style.left).toBe("");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    toggle.focus();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle);
  });

  it("marks progress with a ring, completion with a check, and only failures in red", () => {
    const { rerender } = render(
      <ProjectSectionRail {...props} drawerContent={<p>임시 내용</p>} drawerBadge={{ busy: true }} />,
    );
    const toggle = screen.getByRole("button", { name: "사이드 패널 열기" });
    const status = () => toggle.querySelector("[data-ai-status]")?.getAttribute("data-ai-status");
    expect(status()).toBe("busy");

    rerender(<ProjectSectionRail {...props} drawerContent={<p>임시 내용</p>} drawerBadge={{ ready: true }} />);
    expect(status()).toBe("ready");
    expect(toggle.querySelector(".bg-red-500")).toBeNull();

    rerender(<ProjectSectionRail {...props} drawerContent={<p>임시 내용</p>} drawerBadge={{ failed: true }} />);
    expect(status()).toBe("failed");
    expect(toggle.querySelector(".bg-red-500")).toBeTruthy();

    rerender(<ProjectSectionRail {...props} drawerContent={<p>임시 내용</p>} drawerBadge={{}} />);
    expect(status()).toBeUndefined();
  });

  it("does not show a panel or toggle without content", () => {
    render(<ProjectSectionRail {...props} />);
    expect(screen.queryByLabelText(/사이드 패널/)).toBeNull();
    expect(screen.queryByRole("separator", { name: "섹션 레일 너비" })).toBeNull();
  });

  it("shows the placeholder in developer preview", () => {
    render(<ProjectSectionRail {...props} devPreview />);
    fireEvent.click(screen.getByRole("button", { name: "사이드 패널 열기" }));
    expect(screen.getByText("AI 요청·에셋 패널이 여기에 들어옵니다")).toBeTruthy();
  });

  it("opens, resizes, persists, and closes the panel", () => {
    render(<ProjectSectionRail {...props} drawerContent={<p>임시 내용</p>} />);
    const toggle = screen.getByRole("button", { name: "사이드 패널 열기" });
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const handle = screen.getByRole("separator", { name: "사이드 패널 너비" });
    const initialWidth = Number(handle.getAttribute("aria-valuenow"));
    expect(screen.queryByLabelText("편집 영역으로 돌아가기")).toBeNull();
    expect(handle.parentElement?.id).toBe("project-side-panel");
    expect(handle.querySelector(".tt-side-panel-resize-grip")).toBeTruthy();
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle.getAttribute("aria-valuenow")).toBe(String(initialWidth + 16));
    expect(JSON.parse(localStorage.getItem("tt-side-panel")!)).toEqual({ width: initialWidth + 16, open: true });
    fireEvent.keyDown(handle, { key: "ArrowRight", shiftKey: true });
    expect(handle.getAttribute("aria-valuenow")).toBe(String(initialWidth + 64));
    fireEvent.click(toggle);
    expect(document.getElementById("project-side-panel")?.hasAttribute("inert")).toBe(true);
  });

  it("clamps a saved width below 280px to 280px", () => {
    localStorage.setItem("tt-side-panel", JSON.stringify({ width: 240, open: true }));
    render(<ProjectSectionRail {...props} drawerContent={<p>임시 내용</p>} />);
    expect(screen.getByRole("separator", { name: "사이드 패널 너비" }).getAttribute("aria-valuenow")).toBe("280");
  });

  it("allows keyboard resizing past the old 400px limit", () => {
    localStorage.setItem("tt-side-panel", JSON.stringify({ width: 400, open: true }));
    render(<ProjectSectionRail {...props} drawerContent={<p>임시 내용</p>} />);
    const handle = screen.getByRole("separator", { name: "사이드 패널 너비" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle.getAttribute("aria-valuenow")).toBe("416");
  });

  it("keeps the rail width fixed and closes with Escape inside the panel", () => {
    const style = document.createElement("style");
    style.textContent = readFileSync("app/tool-ui.css", "utf8");
    document.head.append(style);
    render(<ProjectSectionRail {...props} drawerContent={<button>패널 작업</button>} />);
    const panel = document.getElementById("project-side-panel")!;
    const rail = panel.parentElement!;
    expect(panel.hasAttribute("inert")).toBe(true);
    expect(rail.className).toContain("w-[116px]");
    expect(getComputedStyle(panel).position).toBe("absolute");
    fireEvent.click(screen.getByRole("button", { name: "사이드 패널 열기" }));
    expect(panel.hasAttribute("inert")).toBe(false);
    expect(panel.dataset.open).toBe("true");
    expect(rail.className).toContain("w-[116px]");
    fireEvent.keyDown(screen.getByRole("button", { name: "패널 작업" }), { key: "Escape" });
    expect(panel.hasAttribute("inert")).toBe(true);
    expect(panel.dataset.open).toBe("false");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "사이드 패널 열기" }));
    style.remove();
  });

  it("omits the settings button and keeps baseline rail classes when onOpenSettings is not passed", () => {
    const { container } = render(<ProjectSectionRail {...props} slots={getThemeSlots("android")} />);
    expect(screen.queryByRole("button", { name: "설정" })).toBeNull();
    const aside = container.querySelector("aside")!;
    const nav = container.querySelector("nav")!;
    expect(aside.className).not.toContain("flex-col");
    expect(nav.className).toBe("relative grid gap-1");
  });

  it("renders the settings button at the bottom of the full rail when onOpenSettings is passed", () => {
    const onOpenSettings = vi.fn();
    render(<ProjectSectionRail {...props} slots={getThemeSlots("android")} onOpenSettings={onOpenSettings} />);
    const settingsButton = screen.getByRole("button", { name: "설정" });
    fireEvent.click(settingsButton);
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("does not render the settings button in chips variant even when onOpenSettings is passed", () => {
    const onOpenSettings = vi.fn();
    render(<ProjectSectionRail {...props} variant="chips" slots={getThemeSlots("android")} onOpenSettings={onOpenSettings} />);
    expect(screen.queryByRole("button", { name: "설정" })).toBeNull();
  });
});
