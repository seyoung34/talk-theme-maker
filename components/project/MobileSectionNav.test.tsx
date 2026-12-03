import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileSectionNav, mobileSectionLabels } from "@/components/project/MobileSectionNav";
import { sectionLabels, sectionOrder } from "@/components/project/projectModel";
import { androidThemeSlots } from "@/lib/theme/templates";

afterEach(cleanup);

describe("MobileSectionNav", () => {
  it("keeps full accessible names while showing compact mobile labels", () => {
    render(<MobileSectionNav activeSection="main" slots={androidThemeSlots} onSelectSection={vi.fn()} />);

    expect(screen.getByRole("navigation", { name: "화면 선택" })).toHaveClass("w-full", "min-w-0", "overflow-x-auto");

    for (const section of sectionOrder) {
      const button = screen.getByRole("button", { name: sectionLabels[section] });
      expect(button).toHaveAttribute("title", sectionLabels[section]);
      expect(button).toHaveClass("min-h-[52px]", "min-w-[47px]", "shrink-0");
      expect(button).toHaveTextContent(mobileSectionLabels[section]);
      // 음성 제어는 보이는 글자로 버튼을 지목한다. 짧은 label이 접근성 이름에 없으면 지목이 실패한다.
      expect(sectionLabels[section]).toContain(mobileSectionLabels[section]);
    }

    expect(screen.getByRole("button", { name: sectionLabels.main })).toHaveAttribute("aria-current", "page");
  });

  it("selects the requested section", () => {
    const onSelectSection = vi.fn();
    render(<MobileSectionNav activeSection="main" slots={androidThemeSlots} onSelectSection={onSelectSection} />);

    fireEvent.click(screen.getByRole("button", { name: sectionLabels.chatroom }));

    expect(onSelectSection).toHaveBeenCalledWith("chatroom");
  });

  it("renders review chip at the end only when localReview prop is passed", () => {
    const { rerender } = render(
      <MobileSectionNav activeSection="main" slots={androidThemeSlots} onSelectSection={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: "검토" })).toBeNull();

    const onSelect = vi.fn();
    rerender(
      <MobileSectionNav
        activeSection="main"
        slots={androidThemeSlots}
        onSelectSection={vi.fn()}
        localReview={{ active: true, onSelect }}
      />,
    );

    const nav = screen.getByRole("navigation", { name: "화면 선택" });
    const buttons = Array.from(nav.querySelectorAll("button"));
    const reviewButton = screen.getByRole("button", { name: "검토" });
    expect(buttons[buttons.length - 1]).toBe(reviewButton);
    expect(reviewButton).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: sectionLabels.main })).not.toHaveAttribute("aria-current");

    fireEvent.click(reviewButton);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
