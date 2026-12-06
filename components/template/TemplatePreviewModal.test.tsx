import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { TemplatePreviewModal } from "./TemplateGalleryClient";

const preview = (onStart: (platform: "android" | "ios") => void): ComponentProps<typeof TemplatePreviewModal>["preview"] => ({
  title: "Test", eyebrow: "Test", closeLabel: "닫기", androidLabel: "Android 편집 계속하기", iosLabel: "iOS 사용 불가",
  visual: {} as ComponentProps<typeof TemplatePreviewModal>["preview"]["visual"], availablePlatforms: ["android"], onStart,
});

afterEach(() => { cleanup(); localStorage.clear(); });

describe("template preview start", () => {
  it("keeps the original platform button when the gate is off", () => {
    const start = vi.fn();
    const { container } = render(<TemplatePreviewModal preview={preview(start)} roleStart={false} isPreviewLoading onClose={() => {}} />);
    const button = screen.getByRole("button", { name: "Android 편집 계속하기" });
    expect(button.outerHTML).toMatchInlineSnapshot('"<button class=\"whitespace-nowrap rounded-full px-2.5 py-3 text-[12px] font-black transition hover:scale-[0.98] sm:px-4 sm:text-sm bg-[var(--color-inverse-surface)] text-[var(--color-inverse-on-surface)]\" type=\"button\">Android 편집 계속하기</button>"');
    expect(container.textContent).not.toContain("선택한 템플릿으로 시작");
    fireEvent.click(button);
    expect(start).toHaveBeenCalledWith("android");
  });

  it("uses the remembered platform with the gate on", () => {
    localStorage.setItem("kakaotalk-theme-maker:last-platform:v1", "android");
    const start = vi.fn();
    render(<TemplatePreviewModal preview={preview(start)} roleStart isPreviewLoading onClose={() => {}} />);
    expect(screen.queryByText("Android 편집 계속하기")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "선택한 템플릿으로 시작" }));
    expect(start).toHaveBeenCalledWith("android");
    localStorage.clear();
  });
});
