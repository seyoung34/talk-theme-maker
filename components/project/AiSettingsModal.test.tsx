import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_PROVIDER_PROFILE_KEY, AiSettingsModal } from "./AiSettingsModal";

describe("AiSettingsModal", () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it.each(["light", "dark"])("copies the connected job in %s mode and clears feedback on disconnect", async (theme) => {
    document.documentElement.dataset.theme = theme;
    const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    const props = { open: true, previewOutline: true, onPreviewOutlineChange: vi.fn(), onClose: vi.fn() };
    const jobId = "87aa2e83-adcd-4f21-baa1-110c1cb28c7b";
    const view = render(<AiSettingsModal {...props} jobId={jobId} />);
    fireEvent.click(screen.getByRole("button", { name: "AI 엔진" }));
    expect(screen.getByText(jobId)).toHaveClass("font-mono");
    fireEvent.click(screen.getByRole("button", { name: "복사" }));
    expect(copy).toHaveBeenCalledExactlyOnceWith(jobId);
    expect(await screen.findByText("복사됨")).toBeVisible();
    view.rerender(<AiSettingsModal {...props} />);
    expect(screen.getByText("연결된 AI 작업 없음")).toBeVisible();
    expect(screen.queryByText(jobId)).toBeNull();
    expect(screen.queryByRole("button", { name: /복사/ })).toBeNull();
  });

  it("keeps the ID selectable when clipboard access is denied", async () => {
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    render(<AiSettingsModal open previewOutline onPreviewOutlineChange={vi.fn()} onClose={vi.fn()} jobId="job-1" />);
    fireEvent.click(screen.getByRole("button", { name: "AI 엔진" }));
    fireEvent.click(screen.getByRole("button", { name: "복사" }));
    expect(await screen.findByText("복사 실패")).toBeVisible();
    expect(screen.getByText("job-1")).toHaveClass("select-all");
  });

  it("does not render a dialog when closed", () => {
    render(<AiSettingsModal previewOutline onPreviewOutlineChange={vi.fn()} open={false} onClose={vi.fn()} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows local dev badge, persists provider profile to localStorage, and displays feature status", () => {
    render(<AiSettingsModal previewOutline onPreviewOutlineChange={vi.fn()} open onClose={vi.fn()} isProduction={false} />);
    expect(screen.getByRole("dialog", { name: "설정" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "AI 엔진" }));
    expect(screen.getByTestId("ai-settings-env-badge").textContent).toBe("로컬 개발");

    const apiRadio = screen.getByRole("radio", { name: /서비스\(API\)/ });
    const codexRadio = screen.getByRole("radio", { name: /로컬 시험\(codex\)/ });
    const lastButton = screen.getByRole("radio", { name: /로컬 시험\(agy\)/ });

    expect(apiRadio.getAttribute("aria-checked")).toBe("true");
    expect((codexRadio as HTMLButtonElement).disabled).toBe(false);
    expect((lastButton as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(codexRadio);
    expect(codexRadio.getAttribute("aria-checked")).toBe("true");
    expect(localStorage.getItem(AI_PROVIDER_PROFILE_KEY)).toBe("codex");
    expect(screen.getAllByText(/로컬 시험\(codex\) · 읽기 전용/).length).toBe(3);

    fireEvent.click(lastButton);
    expect(lastButton.getAttribute("aria-checked")).toBe("true");
    expect(localStorage.getItem(AI_PROVIDER_PROFILE_KEY)).toBe("agy");
    expect(screen.getAllByText(/로컬 시험\(agy\) · 연결 예정/).length).toBe(3);
  });

  it("disables local provider options in production builds and falls back to api", () => {
    localStorage.setItem(AI_PROVIDER_PROFILE_KEY, "codex");
    render(<AiSettingsModal previewOutline onPreviewOutlineChange={vi.fn()} open onClose={vi.fn()} isProduction />);

    fireEvent.click(screen.getByRole("button", { name: "AI 엔진" }));
    expect(screen.getByTestId("ai-settings-env-badge").textContent).toBe("서비스(API)");
    const apiRadio = screen.getByRole("radio", { name: /서비스\(API\)/ });
    const codexRadio = screen.getByRole("radio", { name: /로컬 시험\(codex\)/ }) as HTMLButtonElement;
    const lastButton = screen.getByRole("radio", { name: /로컬 시험\(agy\)/ }) as HTMLButtonElement;

    expect(apiRadio.getAttribute("aria-checked")).toBe("true");
    expect(codexRadio.disabled).toBe(true);
    expect(lastButton.disabled).toBe(true);

    fireEvent.click(codexRadio);
    expect(apiRadio.getAttribute("aria-checked")).toBe("true");
  });

  it("persists the selected theme", () => {
    render(<AiSettingsModal previewOutline onPreviewOutlineChange={vi.fn()} open onClose={vi.fn()} />);
    const modeGroup = screen.getByRole("radiogroup", { name: "화면 모드" });
    expect(modeGroup.className).toContain("tt-selection-group");
    const lightRadio = screen.getByRole("radio", { name: /라이트/ });
    const darkRadio = screen.getByRole("radio", { name: /다크/ });
    expect(lightRadio.hasAttribute("data-indicator-active")).toBe(true);
    expect(darkRadio.hasAttribute("data-indicator-active")).toBe(false);

    fireEvent.click(darkRadio);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("tt-theme")).toBe("dark");
    expect(darkRadio.hasAttribute("data-indicator-active")).toBe(true);
    expect(lightRadio.hasAttribute("data-indicator-active")).toBe(false);

    fireEvent.click(lightRadio);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(lightRadio.hasAttribute("data-indicator-active")).toBe(true);
  });

  it("uses fixed modal sizing with scrollable content and displays color theme section", () => {
    render(<AiSettingsModal previewOutline onPreviewOutlineChange={vi.fn()} open onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "설정" });
    expect(dialog.className).toContain("w-[min(640px,calc(100vw-32px))]");
    expect(dialog.className).toContain("h-[min(520px,calc(100dvh-48px))]");
    const scrollArea = dialog.querySelector(".tt-thin-scroll");
    expect(scrollArea).toBeTruthy();
    expect(scrollArea?.className).toContain("overflow-y-auto");
    expect(screen.getByText("색상 테마")).toBeTruthy();
    expect(screen.getByText("기본")).toBeTruthy();
    expect(screen.getByText("적용 중")).toBeTruthy();
  });

  it("closes on Escape, backdrop mousedown, and close button while restoring focus to trigger", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>설정 열기</button>
          <AiSettingsModal previewOutline onPreviewOutlineChange={vi.fn()} open={open} onClose={() => setOpen(false)} isProduction={false} />
        </div>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "설정 열기" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "설정" });
    expect(document.activeElement).toBe(dialog);

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));

    fireEvent.click(trigger);
    const backdrop = screen.getByRole("dialog", { name: "설정" }).parentElement!;
    fireEvent.mouseDown(backdrop);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "설정 닫기" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("traps Tab and Shift+Tab focus within enabled buttons", () => {
    render(<AiSettingsModal previewOutline onPreviewOutlineChange={vi.fn()} open onClose={vi.fn()} isProduction={false} />);
    const closeBtn = screen.getByRole("button", { name: "설정 닫기" });
    const lastButton = screen.getByRole("switch", { name: /활성 슬롯 외곽선/ });

    lastButton.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    closeBtn.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(lastButton);
  });

  it("외곽선 토글은 콜백만 부르고 저장소에 남기지 않는다", () => {
    const onChange = vi.fn();
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    render(<AiSettingsModal open onClose={vi.fn()} previewOutline onPreviewOutlineChange={onChange} />);
    const toggle = screen.getByRole("switch", { name: /활성 슬롯 외곽선/ });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(false);
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });
});
