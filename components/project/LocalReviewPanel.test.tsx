import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalReviewPanel } from "@/components/project/LocalReviewPanel";
import type { LocalReviewReport } from "@/components/project/localReview";

afterEach(cleanup);

function makeReport(overrides?: Partial<LocalReviewReport>): LocalReviewReport {
  return {
    platform: "android",
    counts: { blocker: 0, warn: 0, info: 0 },
    fill: [
      { section: "main", total: 10, customized: 3 },
      { section: "tabs", total: 6, customized: 0 },
      { section: "chatroom", total: 8, customized: 2 },
      { section: "more", total: 4, customized: 1 },
      { section: "passcode", total: 5, customized: 0 },
      { section: "common", total: 3, customized: 1 },
    ],
    groups: [
      { id: "contrast", label: "대비", items: [] },
      { id: "fill", label: "채움", items: [] },
      { id: "ai", label: "AI 적용", items: [] },
    ],
    ...overrides,
  };
}

describe("LocalReviewPanel", () => {
  it("renders empty summary when there are no issues", () => {
    render(
      <LocalReviewPanel
        report={makeReport()}
        previewSection="main"
        onPreviewSection={vi.fn()}
        onGoToSlot={vi.fn()}
      />,
    );

    expect(screen.getByRole("region", { name: "로컬 검토" })).toBeTruthy();
    expect(screen.getByText("점검 항목 없음")).toBeTruthy();
    expect(screen.getByText("현재 발견된 점검 항목이 없습니다.")).toBeTruthy();
  });

  it("renders counts, clickable slot items, and non-button items without slotId", () => {
    const onGoToSlot = vi.fn();
    const report = makeReport({
      counts: { blocker: 1, warn: 1, info: 0 },
      groups: [
        {
          id: "contrast",
          label: "대비",
          items: [
            {
              id: "c1",
              severity: "warn",
              title: "대비 낮음 · 채팅방 글자색",
              detail: "채팅방 배경과 2.1:1 (최소 4.5:1)",
              slotId: "chat_bubble_me_color",
              section: "chatroom",
            },
          ],
        },
        { id: "fill", label: "채움", items: [] },
        {
          id: "ai",
          label: "AI 적용",
          items: [
            {
              id: "a1",
              severity: "blocker",
              title: "말풍선 합성 실패",
              detail: "네트워크 오류",
            },
          ],
        },
      ],
    });

    render(
      <LocalReviewPanel
        report={report}
        previewSection="chatroom"
        onPreviewSection={vi.fn()}
        onGoToSlot={onGoToSlot}
      />,
    );

    expect(screen.getByText("차단 1 · 주의 1 · 참고 0")).toBeTruthy();

    const slotButton = screen.getByRole("button", { name: /대비 낮음 · 채팅방 글자색/ });
    fireEvent.click(slotButton);
    expect(onGoToSlot).toHaveBeenCalledWith("chat_bubble_me_color");

    const blockerTitle = screen.getByText("말풍선 합성 실패");
    expect(blockerTitle.closest("button")).toBeNull();
  });

  it("handles preview section chips with aria-pressed", () => {
    const onPreviewSection = vi.fn();
    render(
      <LocalReviewPanel
        report={makeReport()}
        previewSection="chatroom"
        onPreviewSection={onPreviewSection}
        onGoToSlot={vi.fn()}
      />,
    );

    const chatChip = screen.getByRole("button", { name: "채팅방" });
    const mainChip = screen.getByRole("button", { name: "친구·메인" });
    expect(chatChip.getAttribute("aria-pressed")).toBe("true");
    expect(mainChip.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(mainChip);
    expect(onPreviewSection).toHaveBeenCalledWith("main");
  });
});
