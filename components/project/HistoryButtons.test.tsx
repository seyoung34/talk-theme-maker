import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { HistoryButtons } from "./HistoryButtons";

afterEach(cleanup);

it("되돌릴 것이 없는 쪽은 비활성이고, 아이콘 버튼에 이름이 있다", () => {
  const undo = vi.fn(), redo = vi.fn();
  render(<HistoryButtons history={{ canUndo: true, canRedo: false, undo, redo }} className="" />);
  fireEvent.click(screen.getByRole("button", { name: "이전" }));
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(undo).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "다음" }).getAttribute("aria-disabled")).toBe("true");
  expect(screen.getByRole("button", { name: "다음" }).hasAttribute("title")).toBe(false);
  expect(redo).not.toHaveBeenCalled();
});
