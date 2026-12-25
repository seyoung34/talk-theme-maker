import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SaveTemplateDialog } from "./SaveTemplateDialog";

afterEach(cleanup);
const props = () => ({ activeUserTemplate: null, isSaving: false, mode: "saveAs" as const, name: "테마", onClose: vi.fn(), onModeChange: vi.fn(), onNameChange: vi.fn(), onSubmit: vi.fn() });

it("provides an accessible dialog, mobile input and Escape dismissal", async () => {
  const callbacks = props();
  render(<SaveTemplateDialog {...callbacks} />);
  expect(screen.getByRole("dialog", { name: "내 템플릿 저장" })).toBeInTheDocument();
  expect(screen.getByPlaceholderText("템플릿 이름")).toHaveClass("text-base", "sm:text-sm");
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(callbacks.onClose).toHaveBeenCalledOnce());
});

it("keeps the dialog open while saving and prevents duplicate submission", async () => {
  const callbacks = props();
  render(<SaveTemplateDialog {...callbacks} isSaving />);
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(callbacks.onClose).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "저장 중…" })).toBeDisabled();
});

it("asks only for a name when there is nothing to overwrite", () => {
  render(<SaveTemplateDialog {...props()} />);
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  expect(screen.getByLabelText(/^이름/)).toHaveValue("테마");
  expect(screen.getByText("이 브라우저에만 저장돼요")).toBeInTheDocument();
});

it("keeps the overwrite choice and existing name when a template is open", () => {
  render(<SaveTemplateDialog {...props()} activeUserTemplate={{ id: "t", name: "봄 테마", createdAt: 1 }} />);
  expect(screen.getAllByRole("radio")).toHaveLength(2);
  expect(screen.getByText("봄 테마")).toBeInTheDocument();
});

it("restores focus to the current trigger when a mounted root closes", async () => {
  const callbacks = props();
  const view = (open: boolean) => <><button>저장 열기</button><SaveTemplateDialog {...callbacks} open={open} /></>;
  const { rerender } = render(view(false));
  const trigger = screen.getByText("저장 열기");
  trigger.focus();
  rerender(view(true));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  rerender(view(false));
  await waitFor(() => expect(trigger).toHaveFocus());
});

it("returns focus to the visible mobile menu if the original trigger unmounts", async () => {
  const callbacks = props();
  const view = (open: boolean, rail: boolean) => <>
    <button data-editor-menu-trigger tabIndex={rail ? -1 : 0}>상단 메뉴</button>
    {rail ? <button data-editor-menu-trigger>시트 메뉴</button> : null}
    <SaveTemplateDialog {...callbacks} open={open} />
  </>;
  const { rerender } = render(view(false, true));
  screen.getByText("시트 메뉴").focus();
  rerender(view(true, true));
  rerender(view(true, false));
  rerender(view(false, false));
  await waitFor(() => expect(screen.getByText("상단 메뉴")).toHaveFocus());
});
