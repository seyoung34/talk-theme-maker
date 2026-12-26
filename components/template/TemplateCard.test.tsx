import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TemplateCard from "@/components/template/TemplateCard";

describe("TemplateCard", () => {
  it("exposes one interactive surface and opens from it", () => {
    const onOpen = vi.fn();

    render(
      <TemplateCard
        title="멜론소다"
        openLabel="멜론소다 열기"
        onOpen={onOpen}
        mobileVisual={<span>모바일 미리보기</span>}
        desktopVisual={<span>데스크톱 미리보기</span>}
        desktopContent={<span>설명</span>}
        desktopFooter={<span>확인</span>}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName("멜론소다 열기");

    fireEvent.click(buttons[0]);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("keeps the visual inside the card padding when framed and blocks opening when disabled", () => {
    const onOpen = vi.fn();

    render(
      <TemplateCard
        title="픽셀 아트"
        openLabel="픽셀 아트"
        onOpen={onOpen}
        framedVisual
        disabled
        mobileVisual={<span>모바일 액자</span>}
        desktopVisual={<span>데스크톱 액자</span>}
        desktopContent={<span>픽셀 아트</span>}
      />,
    );

    for (const text of ["모바일 액자", "데스크톱 액자"]) {
      const frame = screen.getByText(text).parentElement;
      expect(frame?.className).toContain("border");
      expect(frame?.className).not.toMatch(/-m[xt]-/);
    }
    fireEvent.click(screen.getByRole("button", { name: "픽셀 아트" }));
    expect(onOpen).not.toHaveBeenCalled();
  });
});

it("머문 포인터와 누름만 선로딩으로 보고, 스크롤로 취소된 터치는 세지 않는다", () => {
  vi.useFakeTimers();
  const onIntent = vi.fn();
  const { container } = render(<TemplateCard title="카드" onOpen={vi.fn()} onIntent={onIntent} mobileVisual={null} desktopVisual={null} desktopContent={null} />);
  const button = container.querySelector("button")!;
  fireEvent.pointerEnter(button, { pointerType: "mouse" });
  fireEvent.pointerLeave(button, { pointerType: "mouse" });
  fireEvent.pointerDown(button, { pointerType: "touch" });
  fireEvent.pointerCancel(button, { pointerType: "touch" });
  vi.advanceTimersByTime(500);
  expect(onIntent).not.toHaveBeenCalled();
  fireEvent.pointerEnter(button, { pointerType: "mouse" });
  vi.advanceTimersByTime(200);
  expect(onIntent).toHaveBeenCalledTimes(1);
  fireEvent.pointerDown(button, { pointerType: "mouse" });
  expect(onIntent).toHaveBeenCalledTimes(2);
  vi.useRealTimers();
});
