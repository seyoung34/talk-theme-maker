import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { EditorAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { AutosaveResumeDialog } from "./AutosaveResumeDialog";

const record = { updatedAt: Date.now(), source: { templateId: "basic", platform: "ios", templateName: "봄날 고양이" } } as EditorAutosaveDraft;
const renderDialog = () => {
  const props = { onResume: vi.fn(), onStartNew: vi.fn(), onClose: vi.fn() };
  render(<AutosaveResumeDialog record={record} {...props} />);
  return props;
};
afterEach(cleanup);

it("테마 이름·플랫폼·마지막 편집 시각과 두 선택지를 정해진 순서로 보인다", () => {
  const props = renderDialog();
  const dialog = screen.getByRole("dialog", { name: "편집하던 테마가 있어요" });
  expect(dialog.textContent).toContain("봄날 고양이");
  expect(dialog.textContent).toMatch(/iOS · 마지막 편집/);
  expect(screen.getAllByRole("button").map((button) => button.textContent || button.getAttribute("aria-label"))).toEqual(["닫기", "이어서 편집", "새 테마로 시작"]);
  fireEvent.click(screen.getByRole("button", { name: "이어서 편집" }));
  expect(props.onResume).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "새 테마로 시작" }));
  expect(props.onStartNew).toHaveBeenCalledOnce();
});

it("닫기와 ESC는 답하지 않고 닫으며, ESC가 아래 모달까지 닫지 않는다", () => {
  const props = renderDialog();
  const underlying = vi.fn();
  window.addEventListener("keydown", underlying);
  fireEvent.keyDown(document.body, { key: "Escape" });
  window.removeEventListener("keydown", underlying);
  expect(props.onClose).toHaveBeenCalledOnce();
  expect(underlying).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  expect(props.onClose).toHaveBeenCalledTimes(2);
  expect(props.onResume).not.toHaveBeenCalled();
  expect(props.onStartNew).not.toHaveBeenCalled();
});
