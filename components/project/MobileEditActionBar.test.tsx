import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileEditActionBar } from "@/components/project/MobileEditActionBar";

afterEach(cleanup);

describe("MobileEditActionBar", () => {
  it("shows the template context and every global action while the sheet is collapsed", () => {
    const onBack = vi.fn();
    const onSave = vi.fn();
    const onExport = vi.fn();

    render(
      <MobileEditActionBar
        visible
        isAdminMode={false}
        isSaving={false}
        isExporting={false}
        isPreparingExport={false}
        templateName="메론소다"
        autosaveStatus="saved"
        autosaveSavedAt={Date.now()}
        onBack={onBack}
        onSave={onSave}
        onExport={onExport}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "편집 종료" }));
    fireEvent.click(screen.getByRole("button", { name: "템플릿 저장" }));
    fireEvent.click(screen.getByRole("button", { name: "테마 다운로드" }));

    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onExport).toHaveBeenCalledTimes(1);
    expect(screen.getByText("메론소다")).toBeInTheDocument();
  });

  it("leaves the band out of the tab order once the sheet takes over", () => {
    render(
      <MobileEditActionBar
        visible={false}
        isAdminMode={false}
        isSaving={false}
        isExporting={false}
        isPreparingExport={false}
        templateName="메론소다"
        autosaveStatus="saved"
        autosaveSavedAt={Date.now()}
        onBack={vi.fn()}
        onSave={vi.fn()}
        onExport={vi.fn()}
      />,
    );

    for (const name of ["편집 종료", "템플릿 저장", "테마 다운로드"]) {
      expect(screen.getByRole("button", { name, hidden: true })).toHaveAttribute("tabindex", "-1");
    }
  });
  describe("platformControl", () => {
    const base = {
      isAdminMode: false,
      isSaving: false,
      isExporting: false,
      isPreparingExport: false,
      templateName: "메론소다",
      autosaveStatus: "saved" as const,
      autosaveSavedAt: 1,
      onBack: vi.fn(),
      onSave: vi.fn(),
      onExport: vi.fn(),
    };

    it("renders nothing extra when no control is given (existing markup)", () => {
      const clock = vi.spyOn(Date, "now").mockReturnValue(20787 * 86400000 + 1);
      const { container } = render(<MobileEditActionBar visible {...base} />);
      // 토글이 없을 때 액션바 마크업을 유지한다.
      expect(container.innerHTML).toMatchSnapshot();
      expect(container.querySelector("[inert]")).toBeNull();
      expect(container.querySelectorAll("button")).toHaveLength(3);
      clock.mockRestore();
    });

    it("shows the control immediately before AI and takes it out of the tab order with the band", () => {
      const control = <button type="button">토글</button>;
      const aiControl = { onOpen: vi.fn(), busy: false, ready: false };
      const { rerender } = render(<MobileEditActionBar visible {...base} platformControl={control} aiControl={aiControl} />);
      expect(screen.getByRole("button", { name: "토글" }).closest("[inert]")).toBeNull();
      expect(screen.getByRole("button", { name: "토글" }).parentElement?.nextElementSibling).toContainElement(screen.getByRole("button", { name: "AI 열기" }));
      rerender(<MobileEditActionBar visible={false} {...base} platformControl={control} aiControl={aiControl} />);
      expect(screen.getByRole("button", { name: "토글", hidden: true }).closest("[inert]")).not.toBeNull();
    });

    it("allows overflow only while the ready callout is displayed", () => {
      const aiControl = { onOpen: vi.fn(), busy: false, ready: true, resultKey: "action-bar-overflow:1" };
      const { container, rerender } = render(<MobileEditActionBar visible {...base} aiControl={aiControl} />);
      const inner = () => container.firstElementChild?.firstElementChild;
      expect(screen.getByText("AI 에셋이 준비됐어요")).toBeInTheDocument();
      expect(inner()).not.toHaveClass("overflow-hidden");

      fireEvent.click(screen.getByLabelText("AI 준비 알림 닫기"));
      expect(screen.queryByText("AI 에셋이 준비됐어요")).toBeNull();
      expect(inner()).toHaveClass("overflow-hidden");

      const next = { ...aiControl, resultKey: "action-bar-overflow:2" };
      rerender(<MobileEditActionBar visible={false} {...base} aiControl={next} />);
      expect(inner()).toHaveClass("overflow-hidden");
      rerender(<MobileEditActionBar visible {...base} aiControl={next} />);
      expect(inner()).not.toHaveClass("overflow-hidden");
      rerender(<MobileEditActionBar visible {...base} aiControl={{ ...next, open: true }} />);
      expect(screen.getByLabelText("AI 결과 준비됨")).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(screen.getByLabelText("AI 결과 준비됨"));
      expect(aiControl.onOpen).toHaveBeenCalledOnce();
      expect(inner()).toHaveClass("overflow-hidden");
      rerender(<MobileEditActionBar visible {...base} aiControl={{ ...next, resultKey: undefined }} />);
      expect(inner()).toHaveClass("overflow-hidden");
    });
  });
});

it("adds a hidden AI action outside the tab order", () => {
  render(<MobileEditActionBar visible={false} isAdminMode={false} isSaving={false} isExporting={false} isPreparingExport={false} autosaveStatus="saved" autosaveSavedAt={null} onBack={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} aiControl={{ onOpen: vi.fn(), busy: true, ready: false }} />);
  const button = screen.getByLabelText("AI 생성 중");
  expect(button).toHaveAttribute("tabindex", "-1");
  expect(button).toHaveClass("size-11");
  expect(button.querySelector("span")).toHaveClass("motion-safe:animate-pulse");
});
