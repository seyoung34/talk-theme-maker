import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EditorConfirmDialog } from "./EditorConfirmDialog";

afterEach(cleanup);

it("취소에 먼저 포커스하고 Esc는 취소로 처리한다", () => {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(<EditorConfirmDialog open danger title="저장하지 않고 이동할까요?" description="설명" confirmLabel="이동하기" onCancel={onCancel} onConfirm={onConfirm} />);
  expect(screen.getByRole("alertdialog", { name: "저장하지 않고 이동할까요?" })).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "취소" }));
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onConfirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "이동하기" }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

it("창 안의 클릭은 document까지 올라가지 않아 뒤의 Radix 대화상자가 바깥 누름으로 세지 않는다", () => {
  const onCancel = vi.fn();
  const onDocumentClick = vi.fn();
  document.addEventListener("click", onDocumentClick);
  render(<EditorConfirmDialog open title="이동할까요?" description="설명" confirmLabel="이동하기" onCancel={onCancel} onConfirm={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "취소" }));
  document.removeEventListener("click", onDocumentClick);
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onDocumentClick).not.toHaveBeenCalled();
});
