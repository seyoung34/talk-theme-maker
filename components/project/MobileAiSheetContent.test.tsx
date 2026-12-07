import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MobileAiSheetContent } from "./MobileAiSheetContent";
afterEach(cleanup);
it("shows AI and switches back to direct editing", () => {
  const onEdit = vi.fn();
  render(<MobileAiSheetContent onEdit={onEdit}><p>공유 패널</p></MobileAiSheetContent>);
  expect(screen.queryByText("AI")).not.toBeInTheDocument();
  expect(screen.getByText("공유 패널")).toBeInTheDocument();
  const button = screen.getByRole("button", { name: "편집 패널로 돌아가기" });
  expect(button).toHaveClass("min-h-11");
  fireEvent.click(button);
  expect(onEdit).toHaveBeenCalledOnce();
});
