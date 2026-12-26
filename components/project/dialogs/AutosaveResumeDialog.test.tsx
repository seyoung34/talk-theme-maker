import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { EditorAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { AutosaveResumeDialog } from "./AutosaveResumeDialog";

const record = { updatedAt: Date.now(), source: { templateId: "basic", platform: "ios", templateName: "봄날 고양이" } } as EditorAutosaveDraft;
const renderDialog = () => {
  const props = { onResume: vi.fn(), onStartNew: vi.fn(), onClose: vi.fn() };
  render(<AutosaveResumeDialog record={record} selection={{ source: "user", name: record.source.templateName, platform: "ios", savedAt: 1 }} {...props} />);
  return props;
};
afterEach(cleanup);

it("테마 이름·플랫폼·마지막 편집 시각과 두 선택지를 정해진 순서로 보인다", () => {
  const props = renderDialog();
  const dialog = screen.getByRole("dialog", { name: "어떤 작업을 열까요?" });
  expect(screen.getAllByText("봄날 고양이")).toHaveLength(2);
  expect(dialog.textContent).toContain("선택한 내 템플릿을 수정해 자동 저장하면 최근 작업이 교체돼요.");
  expect(dialog.textContent).toContain(new Date(1).toLocaleString("ko-KR", { hour12: false }));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "최근 작업 이어서 편집" }));
  expect(dialog.textContent).toMatch(/iOS · 마지막 편집/);
  expect(screen.getAllByRole("button").map((button) => button.textContent || button.getAttribute("aria-label"))).toEqual(["닫기", "최근 작업 이어서 편집", "선택한 내 템플릿 열기"]);
  fireEvent.click(screen.getByRole("button", { name: "최근 작업 이어서 편집" }));
  expect(props.onResume).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "선택한 내 템플릿 열기" }));
  expect(props.onStartNew).toHaveBeenCalledOnce();
});

it.each(["base", "system"] as const)("%s 템플릿은 생성이나 저장본 열기와 구분한다", (source) => {
  render(<AutosaveResumeDialog record={record} selection={{ source, name: "시작 테마", platform: "android" }} onResume={vi.fn()} onStartNew={vi.fn()} onClose={vi.fn()} />);
  expect(screen.getByText("시작 테마")).toBeTruthy();
  expect(screen.queryByText(/· 저장 /)).toBeNull();
  expect(screen.getByRole("button", { name: "선택한 템플릿으로 시작" })).toBeTruthy();
});

it.each([
  [{ source: "generate", name: "노을빛 바다", platform: "android" }, "노을빛 바다", "AI 테마 생성하기"],
  [{ source: "ai" }, "요청한 AI 테마", "요청한 AI 테마 열기"],
] as const)("%s 진입에서 AI 생성과 직접 링크 열기를 구분한다", (selection, title, action) => {
  const onStartNew = vi.fn();
  const onResume = vi.fn();
  render(<AutosaveResumeDialog record={record} selection={selection} onResume={onResume} onStartNew={onStartNew} onClose={vi.fn()} />);
  expect(screen.getByText(title)).toBeTruthy();
  expect(screen.queryByText(/· 저장 /)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: action }));
  expect(onStartNew).toHaveBeenCalledOnce();
  expect(onResume).not.toHaveBeenCalled();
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
